/**
 * Lokaler, deterministischer Parser für Trainingsbefehle (Deutsch, Schweizer Schreibweise).
 * Eingabe: Text aus Tastatur-Diktat, Web Speech API oder Tastatur. Kein Netzwerk, kein LLM.
 *
 * Grundsätze:
 *  - Sicherheit zuerst: Symptome und Schmerzen werden vor allem anderen erkannt.
 *  - Nicht genannte Angaben nur aus eindeutigem Satzkontext übernehmen (geplantes Gewicht),
 *    dann mit `loadExplicit = false` markieren – die Bestätigung nennt das Gewicht.
 *  - Unplausible oder mehrdeutige Angaben → `needsConfirmation` mit konkreter Rückfrage.
 */
import { replaceNumberWords } from './numbers';
import type { LoadType, Measure } from '../engine/types';

export type Command =
  | { kind: 'log_set'; reps: number | null; seconds: number | null; load: number | null; loadExplicit: boolean; rir: number | null; technique: boolean; drop: { reps: number; load: number } | null }
  | { kind: 'log_drop'; reps: number; load: number }
  | { kind: 'rir'; rir: number }
  | { kind: 'keep_weight' }
  | { kind: 'adjust_weight'; delta: number }
  | { kind: 'set_weight'; load: number }
  | { kind: 'time_left'; minutes: number }
  | { kind: 'next_exercise' }
  | { kind: 'skip_exercise' }
  | { kind: 'replace_exercise' }
  | { kind: 'end_workout' }
  | { kind: 'pause_workout' }
  | { kind: 'resume_workout' }
  | { kind: 'undo' }
  | { kind: 'correct'; reps: number | null; load: number | null }
  | { kind: 'pain'; location: string | null }
  | { kind: 'symptom' }
  | { kind: 'technique' }
  | { kind: 'breathing' }
  | { kind: 'rest_set'; seconds: number }
  | { kind: 'rest_extend'; seconds: number }
  | { kind: 'rest_skip' }
  | { kind: 'confirm' }
  | { kind: 'deny' }
  | { kind: 'unknown' };

export interface VoiceContext {
  phase: 'set' | 'rest' | 'emom' | 'idle' | 'await_rir' | 'await_confirm';
  loadType: LoadType | null;
  measure: Measure | null;
  plannedLoad: number | null;
  targetReps: number | null;
  bodyweightKg: number | null;
}

export interface ParseResult {
  command: Command;
  confidence: 'high' | 'medium' | 'low';
  needsConfirmation: boolean;
  question: string | null;
  normalized: string;
}

const FILLER = /(?<![\p{L}\d])(äh|ähm|ehm|hm|also|okay|ok|so|halt|mal eben|bitte|jetzt|gerade|diesmal|dieses mal|ich habe|ich hab|hab|habe|geschafft|gemacht|waren|war|es)(?![\p{L}\d])/gu;

export function normalize(raw: string): string {
  let t = raw.toLowerCase().replace(/ß/g, 'ss');
  t = t.replace(/(\d)\s*[x×]\s*(\d)/g, '$1 x $2');
  t = t.replace(/(\d),(\d)/g, '$1.$2'); // Dezimalkomma
  t = t.replace(/(?<!\d)\.|\.(?!\d)|[!?;:"„“«»()]/g, ' ').replace(/(?<!\d),|,(?!\d)/g, ' , ');
  t = t.replace(/\bkilogramm\b|\bkilos\b|\bkg\b/g, 'kilo');
  t = t.replace(/\bwdh\b|\bwiederholung\b|\breps\b|\brep\b|\bwiederholungen\b/g, 'wdh');
  t = t.replace(/\bsek\b|\bsekunde\b|\bsekunden\b|\bsec\b/g, 'sekunden');
  t = t.replace(/\bminute\b|\bmin\b|\bminuten\b/g, 'minuten');
  t = t.replace(/(\d)(kilo|wdh)\b/g, '$1 $2');
  t = replaceNumberWords(t.replace(/\s+/g, ' ').trim());
  // getrennte Dezimalzahlen nach Ersatz: "77 . 5" kommt durch Satzzeichen-Entfernung nicht vor
  return t.replace(/\s+/g, ' ').trim();
}

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const num = (s: string | undefined): number | null => (s == null ? null : Number(s));

function result(command: Command, confidence: ParseResult['confidence'], normalized: string, question: string | null = null): ParseResult {
  return { command, confidence, needsConfirmation: question != null, question, normalized };
}

const BODY_PARTS = ['schulter', 'ellbogen', 'ellenbogen', 'knie', 'rücken', 'ruecken', 'handgelenk', 'nacken', 'hüfte', 'huefte', 'brust', 'leiste', 'oberschenkel', 'wade', 'bizeps', 'trizeps'];

export function parse(raw: string, ctx: VoiceContext): ParseResult {
  const n = normalize(raw);
  const t = n.replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return result({ kind: 'unknown' }, 'low', n, 'Nicht verstanden. Bitte wiederholen oder antippen.');

  // ---------- Sicherheit ----------
  // Verneinte Beschwerden ("keine Schmerzen", "schmerzfrei", "nicht übel") sind keine Meldung
  const ts = t
    .replace(/(keine?n?|kein|ohne|nicht|null)\s+(\p{L}+\s+)?(schmerz\p{L}*|weh|übel|uebel|schwindel\p{L}*|schwindlig|probleme?)/gu, ' ')
    .replace(/schmerzfrei|beschwerdefrei|tut nicht weh|alles gut|alles ok/g, ' ');
  if (/(schwindel|schwindlig|übel|uebel|schlecht geworden|mir ist schlecht|brustschmerz|stechen in der brust|herzrasen|herzstolpern|schwarz vor (den )?augen|ohnmacht|kollabier)/.test(ts)) {
    return result({ kind: 'symptom' }, 'high', n);
  }
  if (/(schmerz|tut weh|weh getan|zwickt|zieht stark|sticht|stechend|verletz|verrissen|gezerrt|knackt und tut)/.test(ts)) {
    const loc = BODY_PARTS.find((b) => ts.includes(b)) ?? null;
    return result({ kind: 'pain', location: loc ? loc.replace('ellenbogen', 'ellbogen').replace('ruecken', 'rücken').replace('huefte', 'hüfte') : null }, 'high', n);
  }

  // ---------- Bestätigung ----------
  if (ctx.phase === 'await_confirm') {
    if (/(?<![\p{L}])(nein|nicht|falsch|aber|nö|no|stopp|abbrechen|verwerfen)(?![\p{L}])/u.test(n)) {
      // "nein, sieben" → Korrektur als neue Eingabe statt Bestätigung
      if (!/\d/.test(t)) return result({ kind: 'deny' }, 'high', n);
    } else if (/^((ja|jawohl|genau|stimmt|richtig|korrekt|passt|jep|yes|bestätigen|ok|okay|so ist es|exakt)\s*,?\s*)+$/u.test(n)) {
      return result({ kind: 'confirm' }, 'high', n);
    }
  }

  // ---------- Steuerbefehle ----------
  if (/((training|einheit|workout)\s*(jetzt\s*)?(beenden|beende|abschliessen|fertig|stoppen|stopp|aus)|(beende|stopp|stoppe)\s*(das\s*)?(training|workout|einheit)|schluss für heute|feierabend|ich bin fertig|fertig für heute)/.test(t)) {
    return result({ kind: 'end_workout' }, 'high', n);
  }
  const tl = new RegExp(`(nur noch|noch|bloss noch|lediglich)\\s*${NUM}\\s*minuten`).exec(t);
  if (tl && !/pause/.test(t)) return result({ kind: 'time_left', minutes: num(tl[2])! }, 'high', n);
  if (/(training|einheit)\s*(pausieren|unterbrechen|anhalten)|^(pausieren|unterbrechen)$|kurz unterbrechen/.test(t)) return result({ kind: 'pause_workout' }, 'high', n);
  if (/(weitermachen|weiter machen|fortsetzen|training fortsetzen|weiter gehts|weiter geht)/.test(t) && !/übung/.test(t)) return result({ kind: 'resume_workout' }, 'high', n);
  if (/(nächste|naechste|nächsten|weiter zur nächsten)\s*(übung|uebung)|übung (ist )?(fertig|erledigt|abgeschlossen)|^nächste$/.test(t)) return result({ kind: 'next_exercise' }, 'high', n);
  if (/pause\s*(überspringen|beenden|abbrechen|vorbei)/.test(t)) return result({ kind: 'rest_skip' }, 'high', n);
  if (/(übung\s*)?(überspringen|auslassen|skippen|weglassen)/.test(t)) return result({ kind: 'skip_exercise' }, 'high', n);
  if (/(übung\s*)?(ersetzen|austauschen|tauschen)|andere übung|alternative/.test(t)) return result({ kind: 'replace_exercise' }, 'high', n);
  if (/(rückgängig|rueckgaengig|letzten?\s*(satz|eintrag)\s*(löschen|streichen|entfernen)|lösch\w*\s*(das|den letzten)|falsch erfasst|das war falsch|^(das\s*)?falsch$)/.test(t) && !/\d/.test(t)) return result({ kind: 'undo' }, 'high', n);

  // Korrektur: "Korrektur: es waren sieben", "nein, sieben", "korrigiere auf sieben mit zwanzig"
  const corr = new RegExp(`^(korrektur|korrigier\\w*|nein|falsch|doch)\\b.*?${NUM}(?:\\s*wdh)?(?:\\s*(?:mit|bei|x)\\s*${NUM})?`).exec(t);
  if (corr) {
    return result({ kind: 'correct', reps: num(corr[2]), load: num(corr[3]) }, 'high', n);
  }

  // ---------- Pausen ----------
  if (/pause\s*(überspringen|beenden|abbrechen|vorbei)|(ich bin|bin)\s*bereit|los gehts|weiter$|^weiter\b/.test(t)) return result({ kind: 'rest_skip' }, 'high', n);
  if (/(pause|erholung)\s*(verlängern|länger)|(mehr|längere)\s*pause|brauche (noch )?(mehr )?(zeit|pause)/.test(t)) {
    const m = new RegExp(`${NUM}\\s*(minuten|sekunden)`).exec(t);
    const secs = m ? (m[2] === 'minuten' ? num(m[1])! * 60 : num(m[1])!) : 60;
    return result({ kind: 'rest_extend', seconds: secs }, 'high', n);
  }
  const rs = new RegExp(`${NUM}\\s*(minuten|sekunden)\\s*pause|pause\\s*(?:auf|von)?\\s*${NUM}\\s*(minuten|sekunden)?`).exec(t);
  if (rs && !/wdh|kilo/.test(t)) {
    const v = num(rs[1] ?? rs[3])!;
    const unit = rs[2] ?? rs[4] ?? (v <= 10 ? 'minuten' : 'sekunden');
    return result({ kind: 'rest_set', seconds: Math.round(unit === 'minuten' ? v * 60 : v) }, 'high', n);
  }

  // ---------- Gewicht ----------
  if (/(gewicht|last)\s*(bleibt|lassen|gleich|halten)|gleiches gewicht|gleich schwer|gewicht beibehalten|bleib\w* (beim|bei dem) gewicht/.test(t) && !/\bwdh\b/.test(t)) return result({ kind: 'keep_weight' }, 'high', n);
  const adj = new RegExp(`${NUM}\\s*(?:kilo)?\\s*(weniger|leichter|runter|abziehen|ab|mehr|schwerer|drauf|rauf|dazu|hoch)`).exec(t);
  const looksLikeSet = new RegExp(`^${NUM}\\s*(?:wdh\\s*)?(?:mit|bei|x|mal)\\b`).test(t);
  if (adj && !/\bwdh\b/.test(t) && !/(gegangen|drin|reserve|tank|übrig|möglich)/.test(t) && !looksLikeSet) {
    const sign = /weniger|leichter|runter|abziehen|ab/.test(adj[2]!) ? -1 : 1;
    return result({ kind: 'adjust_weight', delta: sign * num(adj[1])! }, 'high', n);
  }
  const setW = new RegExp(`^(?:geh\\w*|mach\\w*|nimm|wechsel\\w*|stell\\w*)?\\s*(?:auf|mit)\\s*${NUM}\\s*(?:kilo)?\\s*(?:gehen|wechseln|erhöhen|reduzieren|weiter)?$`).exec(t);
  if (setW && ctx.phase !== 'set') return result({ kind: 'set_weight', load: num(setW[1])! }, 'medium', n);

  // ---------- Technik / Atmung ----------
  const technique = /(technik|form|ausführung)\s*(war\s*)?(schlecht|unsauber|nicht sauber|gebrochen|eingebrochen)|unsauber|nicht sauber|geschummelt|abgefälscht/.test(t);
  const breathing = /(keine luft|ausser atem|ausser puste|atmung|luft (fehlt|weg)|kaum luft|puste)/.test(t);

  // ---------- RIR ----------
  const rir = parseRir(t);
  const nums = [...t.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

  if (ctx.phase === 'await_rir') {
    if (rir != null) return result({ kind: 'rir', rir }, 'high', n);
    if (nums.length === 1 && nums[0]! <= 6 && !/kilo|wdh/.test(t)) return result({ kind: 'rir', rir: Math.min(5, nums[0]!) }, 'high', n);
  }
  if (rir != null && !hasSetPhrase(t)) return result({ kind: 'rir', rir }, 'high', n);

  // ---------- Dropsatz allein ("acht ohne Zusatzgewicht hinterher") ----------
  const dropOnly = new RegExp(`^${NUM}\\s*(?:wdh\\s*)?(?:ohne\\s*(?:zusatz)?gewicht|mit körpergewicht|bodyweight|ohne|mit\\s*${NUM}\\s*kilo)?\\s*(?:als\\s*)?(hinterher|danach|drop\\w*|nachgelegt|anschliessend)`).exec(t) ?? new RegExp(`^(?:drop\\w*|dropsatz)\\s*${NUM}\\s*(?:wdh)?\\s*(?:ohne\\s*(?:zusatz)?gewicht|mit\\s*${NUM}\\s*kilo)?`).exec(t);
  if (dropOnly && !/(\bund\b|\bdann\b).*\d/.test(t.replace(dropOnly[0], ''))) {
    const reps = num(dropOnly[1])!;
    const load = num(dropOnly[2]) ?? 0;
    return result({ kind: 'log_drop', reps, load }, 'high', n);
  }

  // ---------- Satz erfassen ----------
  const set = parseSetPhrases(t, ctx);
  if (set) {
    const cmd: Command = { kind: 'log_set', reps: set.main.reps, seconds: set.main.seconds, load: set.main.load, loadExplicit: set.main.loadExplicit, rir, technique, drop: set.drop };
    const q = plausibility(cmd, ctx, set.ambiguous);
    return result(cmd, q ? 'medium' : 'high', n, q);
  }
  if (technique) return result({ kind: 'technique' }, 'high', n);
  if (breathing) return result({ kind: 'breathing' }, 'high', n);
  return result({ kind: 'unknown' }, 'low', n, 'Nicht verstanden. Bitte wiederholen oder antippen.');
}

function parseRir(t: string): number | null {
  if (/(am limit|bis zum versagen|versagen|nichts mehr|keine mehr|keine einzige mehr|komplett platt|nichts im tank|null reserve|0 reserve|ging nichts mehr|letzte war hart am limit)/.test(t)) return 0;
  const m = new RegExp(`${NUM}\\s*(?:wdh\\s*)?(?:mehr\\s*)?(?:wäre|waere|wären|waeren|hätte|haette|hätten|würde|wuerde|würden|ginge|gingen|könnte|koennte|hätt)?\\s*(?:noch\\s*)?(?:mehr\\s*)?(?:gut\\s*)?(?:gegangen|drin|möglich|im tank|in reserve|reserve|übrig|uebrig|gehen|gegangen sein)`).exec(t);
  if (m) return Math.min(5, num(m[1])!);
  const m2 = new RegExp(`(?:noch|reserve|rir)\\s*${NUM}\\s*(?:im tank|in reserve|übrig|drin)?$`).exec(t);
  if (m2 && /(tank|reserve|rir|übrig|drin)/.test(t)) return Math.min(5, num(m2[1])!);
  return null;
}

function hasSetPhrase(t: string): boolean {
  // Satzangabe vorhanden, wenn eine Zahl ausserhalb der RIR-Phrase steht
  const stripped = t.replace(new RegExp(`${NUM}\\s*(?:wdh\\s*)?(?:mehr\\s*)?(?:wäre|waere|wären|hätte|würde|ginge|gingen)?\\s*(?:noch\\s*)?(?:mehr\\s*)?(?:gut\\s*)?(?:gegangen|drin|möglich|im tank|in reserve|reserve|übrig)`), ' ').replace(/(?:noch|reserve|rir)\s*\d+\s*(?:im tank|in reserve|übrig|drin)?/, ' ');
  return /\d/.test(stripped);
}

interface SetPart {
  reps: number | null;
  seconds: number | null;
  load: number | null;
  loadExplicit: boolean;
}

function parseOne(seg: string, ctx: VoiceContext): (SetPart & { ambiguous: boolean }) | null {
  const s = seg.trim();
  if (!s) return null;
  const bw = /(ohne\s*(zusatz)?gewicht|ohne zusatz|mit körpergewicht|körpergewicht|bodyweight|ohne last)/.test(s);
  // Sekunden
  const sec = new RegExp(`${NUM}\\s*sekunden`).exec(s);
  if (sec && ctx.measure === 'seconds') {
    const l = new RegExp(`(?:mit|bei)\\s*${NUM}\\s*kilo`).exec(s);
    return { reps: null, seconds: num(sec[1]), load: l ? num(l[1]) : ctx.plannedLoad, loadExplicit: !!l, ambiguous: false };
  }
  // a) R (wdh|mal|stück)? (mit|bei|à|x) L (kilo)?
  // "L (kilo)? mal|x R wdh": Wiederholungs-Einheit hinter der zweiten Zahl → erste Zahl ist das Gewicht
  let m = new RegExp(`^(?:plus\\s*)?${NUM}\\s*(?:kilo\\s*)?(?:x|mal)\\s*${NUM}\\s*wdh`).exec(s);
  if (m) return { reps: num(m[2]), seconds: null, load: num(m[1]), loadExplicit: true, ambiguous: false };
  // a) R (wdh|mal|stück)? (mit|bei|à|x) L (kilo)?
  m = new RegExp(`${NUM}\\s*(?:wdh|mal|stück|stueck)?\\s*(?:je seite|pro seite|pro bein)?\\s*(?:mit|bei|à|a|x|zu|mal)\\s*(?:plus\\s*)?${NUM}\\s*(?:kilo)?`).exec(s);
  if (m) return { reps: num(m[1]), seconds: null, load: num(m[2]), loadExplicit: true, ambiguous: false };
  // c) L kilo (x|mal)? R (wdh|mal)?
  m = new RegExp(`(?:plus\\s*)?${NUM}\\s*kilo\\s*(?:,\\s*)?(?:x|mal|für|fuer)?\\s*${NUM}\\s*(?:wdh|mal)?`).exec(s);
  if (m) return { reps: num(m[2]), seconds: null, load: num(m[1]), loadExplicit: true, ambiguous: false };
  // b) R wdh ,? L (kilo)?
  m = new RegExp(`${NUM}\\s*wdh\\s*(?:,\\s*)?(?:mit\\s*|bei\\s*)?${NUM}\\s*(?:kilo)?`).exec(s);
  if (m) return { reps: num(m[1]), seconds: null, load: num(m[2]), loadExplicit: true, ambiguous: false };
  // f) R ohne Gewicht / mit Körpergewicht
  m = new RegExp(`${NUM}\\s*(?:wdh|mal|stück)?`).exec(s);
  if (m && bw) return { reps: num(m[1]), seconds: null, load: 0, loadExplicit: true, ambiguous: false };
  // nur Last: "zwanzig kilo"
  const onlyLoad = new RegExp(`^(?:mit\\s*)?(?:plus\\s*)?${NUM}\\s*kilo$`).exec(s);
  if (onlyLoad) return { reps: null, seconds: null, load: num(onlyLoad[1]), loadExplicit: true, ambiguous: true };
  // zwei Zahlen ohne Verbindung: "acht zwanzig"
  const two = new RegExp(`^(?:nur\\s*|noch\\s*|genau\\s*)*${NUM}(?:\\s*,\\s*|\\s+)${NUM}$`).exec(s);
  if (two) {
    const a = num(two[1])!;
    const b = num(two[2])!;
    return resolveTwo(a, b, ctx);
  }
  // Wiederholungen + unverständliche Last: "4 mit <unbekannt>" → Rückfrage
  const unk = new RegExp(`^${NUM}\\s*(?:wdh)?\\s*(?:mit|bei)\\s*[\\p{L}]+$`, 'u').exec(s);
  if (unk && !bw) return { reps: num(unk[1]), seconds: null, load: null, loadExplicit: false, ambiguous: true };
  // e) nur Wiederholungen
  m = new RegExp(`^(?:nur\\s*|noch\\s*|genau\\s*|knapp\\s*)*${NUM}\\s*(?:wdh|mal|stück|stueck)?(?:\\s*je seite|\\s*pro seite|\\s*pro bein)?(?:\\s*(?:geschafft|sauber|gemacht|erledigt))?(?:\\s*,.*)?$`).exec(s);
  if (m) {
    if (ctx.measure === 'seconds') return { reps: null, seconds: num(m[1]), load: ctx.plannedLoad, loadExplicit: false, ambiguous: false };
    return { reps: num(m[1]), seconds: null, load: ctx.loadType === 'bodyweight' ? 0 : ctx.plannedLoad, loadExplicit: ctx.loadType === 'bodyweight', ambiguous: false };
  }
  return null;
}

/** Zwei nackte Zahlen: Kontext entscheidet, welche Wiederholung und welche Last ist. */
function resolveTwo(a: number, b: number, ctx: VoiceContext): SetPart & { ambiguous: boolean } {
  const planned = ctx.plannedLoad;
  const target = ctx.targetReps;
  const fitsLoad = (x: number) => planned != null && planned > 0 && Math.abs(x - planned) <= Math.max(planned * 0.2, 2.5);
  const fitsReps = (x: number) => Number.isInteger(x) && x >= 1 && x <= (target != null ? target * 2 + 3 : 30);
  const ab = fitsReps(a) && fitsLoad(b);
  const ba = fitsLoad(a) && fitsReps(b);
  if (ab && ba && a !== b) return { reps: a, seconds: null, load: b, loadExplicit: true, ambiguous: true };
  if (ab) return { reps: a, seconds: null, load: b, loadExplicit: true, ambiguous: false };
  if (ba) return { reps: b, seconds: null, load: a, loadExplicit: true, ambiguous: false };
  return { reps: a, seconds: null, load: b, loadExplicit: true, ambiguous: true };
}

function parseSetPhrases(t: string, ctx: VoiceContext): { main: SetPart; drop: { reps: number; load: number } | null; ambiguous: boolean } | null {
  // RIR-Phrase entfernen, damit sie nicht als Satz gelesen wird
  let s = t
    .replace(new RegExp(`,?\\s*${NUM}\\s*(?:wdh\\s*)?(?:mehr\\s*)?(?:wäre|waere|wären|hätte|würde|ginge|gingen)?\\s*(?:noch\\s*)?(?:mehr\\s*)?(?:gut\\s*)?(?:gegangen|drin|möglich|im tank|in reserve|reserve|übrig)`), ' ')
    .replace(/(am limit|bis zum versagen|nichts mehr|keine mehr)/, ' ')
    .replace(/(technik|form)\s*(war\s*)?(schlecht|unsauber|nicht sauber)|unsauber|nicht sauber/, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^,\s*|\s*,$/g, '');
  if (!/\d/.test(s)) return null;
  // Dropsatz: "<A> und|dann|danach|hinterher <B>"
  const parts = s.split(/\s*(?:,\s*)?\b(?:und dann|und danach|und hinterher|dann|danach|hinterher|anschliessend|und|plus dropsatz|dropsatz|drop)\b\s*/).filter((p) => /\d/.test(p));
  if (parts.length >= 2) {
    const a = parseOne(parts[0]!, ctx);
    const bRaw = parts[1]!;
    const b = parseOne(bRaw, { ...ctx, plannedLoad: 0 });
    if (a && b && b.reps != null) {
      const dropLoad = /ohne|körpergewicht|bodyweight/.test(bRaw) ? 0 : b.loadExplicit ? b.load ?? 0 : 0;
      return { main: a, drop: { reps: b.reps, load: dropLoad }, ambiguous: a.ambiguous };
    }
  }
  const one = parseOne(s, ctx);
  if (!one) return null;
  return { main: one, drop: null, ambiguous: one.ambiguous };
}

/** Rückfrage bei unplausiblen Werten (Fall L). */
function plausibility(cmd: Extract<Command, { kind: 'log_set' }>, ctx: VoiceContext, ambiguous: boolean): string | null {
  const loadTxt = (l: number | null) => (l == null ? '' : ctx.loadType === 'added' ? (l === 0 ? ' ohne Zusatzgewicht' : ` mit plus ${fmt(l)} Kilo`) : ` mit ${fmt(l)} Kilo`);
  if (cmd.reps == null && cmd.seconds == null) return `Wie viele Wiederholungen${loadTxt(cmd.load)}?`;
  if (ambiguous) return `${cmd.reps} Wiederholungen${loadTxt(cmd.load)}, richtig?`;
  if (cmd.reps != null && (cmd.reps > 60 || (ctx.targetReps != null && cmd.reps > ctx.targetReps * 2 + 4))) return `${cmd.reps} Wiederholungen, richtig?`;
  if (cmd.reps != null && !cmd.loadExplicit && ctx.targetReps != null && cmd.reps < ctx.targetReps * 0.5) return `Nur ${cmd.reps} ${cmd.reps === 1 ? 'Wiederholung' : 'Wiederholungen'}, richtig?`;
  if (cmd.loadExplicit && cmd.load != null && ctx.plannedLoad != null && ctx.loadType !== 'bodyweight') {
    const p = ctx.plannedLoad;
    const dev = Math.abs(cmd.load - p) / Math.max(p, 10);
    if (dev > 0.35 && !(cmd.load === 0 && ctx.loadType === 'added')) {
      return `${cmd.reps ?? cmd.seconds}${cmd.seconds != null ? ' Sekunden' : ' Wiederholungen'}${loadTxt(cmd.load)}? Geplant waren ${fmt(p)} Kilo.`;
    }
  }
  if (cmd.load == null && ctx.loadType != null && ctx.loadType !== 'bodyweight') return `${cmd.reps} Wiederholungen. Mit welchem Gewicht?`;
  return null;
}

const fmt = (x: number): string => (Number.isInteger(x) ? String(x) : String(x).replace('.', ','));
