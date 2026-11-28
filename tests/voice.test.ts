/**
 * Sprach-Parser: Testkorpus (Handoff §7.3, Fall D, Fall L) + Robustheit gegen Diktat-Varianten.
 * Akzeptanz: ≥ 95 % korrekt interpretierte Standardbefehle. Ziel in diesem Korpus: 100 %.
 */
import { describe, expect, it } from 'vitest';
import { parse, type VoiceContext, type Command } from '../src/voice/parser';
import { wordToNumber } from '../src/voice/numbers';
import { writeFileSync, mkdirSync } from 'node:fs';

const BENCH: VoiceContext = { phase: 'set', loadType: 'external', measure: 'reps', plannedLoad: 75, targetReps: 4, bodyweightKg: 82 };
const DIPS: VoiceContext = { phase: 'set', loadType: 'added', measure: 'reps', plannedLoad: 20, targetReps: 8, bodyweightKg: 82 };
const PULL: VoiceContext = { phase: 'set', loadType: 'added', measure: 'reps', plannedLoad: 7.5, targetReps: 4, bodyweightKg: 82 };
const AUS: VoiceContext = { phase: 'set', loadType: 'bodyweight', measure: 'reps', plannedLoad: 0, targetReps: 12, bodyweightKg: 82 };
const FARMER: VoiceContext = { phase: 'set', loadType: 'perHand', measure: 'seconds', plannedLoad: 24, targetReps: 45, bodyweightKg: 82 };
const REST: VoiceContext = { ...DIPS, phase: 'rest' };
const RIRQ: VoiceContext = { ...BENCH, phase: 'await_rir' };
const CONF: VoiceContext = { ...BENCH, phase: 'await_confirm' };
const EMOM: VoiceContext = { phase: 'emom', loadType: 'added', measure: 'reps', plannedLoad: 0, targetReps: 10, bodyweightKg: 82 };

type Expect = Partial<Record<string, unknown>> & { kind: Command['kind']; confirm?: boolean };
const C: [string, VoiceContext, Expect][] = [
  // ---- Handoff-Beispiele ----
  ['Acht mit zwanzig Kilo.', DIPS, { kind: 'log_set', reps: 8, load: 20, confirm: false }],
  ['Vier Wiederholungen, fünfundsiebzig.', BENCH, { kind: 'log_set', reps: 4, load: 75, confirm: false }],
  ['Diesmal nur sechs.', DIPS, { kind: 'log_set', reps: 6, load: 20, loadExplicit: false, confirm: false }],
  ['Eine wäre noch gegangen.', BENCH, { kind: 'rir', rir: 1 }],
  ['Acht ohne Zusatzgewicht hinterher.', DIPS, { kind: 'log_drop', reps: 8, load: 0 }],
  ['Das Gewicht bleibt gleich.', REST, { kind: 'keep_weight' }],
  ['Mach zweieinhalb Kilo weniger.', REST, { kind: 'adjust_weight', delta: -2.5 }],
  ['Ich habe nur noch zehn Minuten.', REST, { kind: 'time_left', minutes: 10 }],
  ['Nächste Übung.', REST, { kind: 'next_exercise' }],
  ['Training beenden.', REST, { kind: 'end_workout' }],
  // ---- Fall D: Dropsatz in einem Satz ----
  ['Sechs mit zwanzig Kilo und acht ohne Gewicht.', DIPS, { kind: 'log_set', reps: 6, load: 20, drop: { reps: 8, load: 0 } }],
  ['6 mit 20 kg, dann 8 ohne Zusatzgewicht', DIPS, { kind: 'log_set', reps: 6, load: 20, drop: { reps: 8, load: 0 } }],
  ['sechs mit zwanzig danach acht mit Körpergewicht', DIPS, { kind: 'log_set', reps: 6, load: 20, drop: { reps: 8, load: 0 } }],
  ['Dropsatz acht ohne Gewicht', DIPS, { kind: 'log_drop', reps: 8, load: 0 }],
  // ---- Fall L: Mehrdeutigkeit ----
  ['Acht mit zwanzig.', DIPS, { kind: 'log_set', reps: 8, load: 20, confirm: false }],
  ['Acht mit zwanzig.', BENCH, { kind: 'log_set', reps: 8, load: 20, confirm: true }],
  ['acht zwanzig', DIPS, { kind: 'log_set', reps: 8, load: 20, confirm: false }],
  ['zwanzig acht', DIPS, { kind: 'log_set', reps: 8, load: 20, confirm: false }],
  ['vier fünfundsiebzig', BENCH, { kind: 'log_set', reps: 4, load: 75, confirm: false }],
  ['drei vierzig', BENCH, { kind: 'log_set', confirm: true }],
  ['zwanzig Kilo', DIPS, { kind: 'log_set', reps: null, load: 20, confirm: true }],
  ['achtzig', BENCH, { kind: 'log_set', reps: 80, confirm: true }],
  // ---- Satzmeldungen Varianten ----
  ['vier', BENCH, { kind: 'log_set', reps: 4, load: 75, loadExplicit: false, confirm: false }],
  ['4', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['drei', BENCH, { kind: 'log_set', reps: 3, load: 75 }],
  ['fünf Wiederholungen', BENCH, { kind: 'log_set', reps: 5, load: 75 }],
  ['5 Wdh', BENCH, { kind: 'log_set', reps: 5, load: 75 }],
  ['vier mal fünfundsiebzig', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['4x75', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['4 × 75', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['75 kg 4 mal', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['fünfundsiebzig Kilo vier Wiederholungen', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['Vier mit siebenundsiebzig komma fünf', BENCH, { kind: 'log_set', reps: 4, load: 77.5 }],
  ['vier mit siebenundsiebzigeinhalb', BENCH, { kind: 'log_set', reps: 4, load: 77.5 }],
  ['4 mit 77,5 Kilo', BENCH, { kind: 'log_set', reps: 4, load: 77.5 }],
  ['4 mit 77.5', BENCH, { kind: 'log_set', reps: 4, load: 77.5 }],
  ['drei Wiederholungen mit achtzig Kilo', BENCH, { kind: 'log_set', reps: 3, load: 80 }],
  ['Äh, vier mit fünfundsiebzig', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['ok also vier', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['Habe vier geschafft', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['genau vier', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['nur drei', BENCH, { kind: 'log_set', reps: 3, load: 75 }],
  ['Acht Wiederholungen mit zwanzig Kilo', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['acht mit plus zwanzig', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['acht bei zwanzig kilo', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['zehn ohne Zusatzgewicht', DIPS, { kind: 'log_set', reps: 10, load: 0 }],
  ['zehn mit Körpergewicht', DIPS, { kind: 'log_set', reps: 10, load: 0 }],
  ['acht', DIPS, { kind: 'log_set', reps: 8, load: 20, loadExplicit: false }],
  ['sieben', DIPS, { kind: 'log_set', reps: 7, load: 20 }],
  ['Fünf mit siebeneinhalb', PULL, { kind: 'log_set', reps: 5, load: 7.5 }],
  ['fünf mit sieben komma fünf kilo', PULL, { kind: 'log_set', reps: 5, load: 7.5 }],
  ['vier mit zehn', PULL, { kind: 'log_set', reps: 4, load: 10 }],
  ['vier mit zwölfeinhalb', PULL, { kind: 'log_set', reps: 4, load: 12.5 }],
  ['vier', PULL, { kind: 'log_set', reps: 4, load: 7.5 }],
  ['zwölf', AUS, { kind: 'log_set', reps: 12, load: 0, loadExplicit: true }],
  ['fünfzehn Wiederholungen', AUS, { kind: 'log_set', reps: 15, load: 0 }],
  ['zwölf sauber', AUS, { kind: 'log_set', reps: 12 }],
  ['fünfundvierzig Sekunden', FARMER, { kind: 'log_set', seconds: 45, load: 24 }],
  ['45 Sekunden mit 24 Kilo', FARMER, { kind: 'log_set', seconds: 45, load: 24 }],
  ['vierzig', FARMER, { kind: 'log_set', seconds: 40 }],
  ['hundertfünf Kilo drei mal', { ...BENCH, plannedLoad: 105, targetReps: 3 }, { kind: 'log_set', reps: 3, load: 105 }],
  ['drei mit hundertzwanzig', { ...BENCH, plannedLoad: 120, targetReps: 3 }, { kind: 'log_set', reps: 3, load: 120 }],
  ['drei mit einhundertzwei komma fünf', { ...BENCH, plannedLoad: 102.5, targetReps: 3 }, { kind: 'log_set', reps: 3, load: 102.5 }],
  ['acht je Seite', { ...AUS, measure: 'repsPerSide', targetReps: 8 }, { kind: 'log_set', reps: 8 }],
  ['acht pro Bein mit zehn Kilo', { ...BENCH, loadType: 'perHand', measure: 'repsPerSide', plannedLoad: 10, targetReps: 8 }, { kind: 'log_set', reps: 8, load: 10 }],
  // ---- Satz + RIR / Technik ----
  ['Vier, eine wäre noch gegangen', BENCH, { kind: 'log_set', reps: 4, load: 75, rir: 1 }],
  ['vier mit fünfundsiebzig zwei wären noch gegangen', BENCH, { kind: 'log_set', reps: 4, load: 75, rir: 2 }],
  ['acht, am Limit', DIPS, { kind: 'log_set', reps: 8, rir: 0 }],
  ['acht bis zum Versagen', DIPS, { kind: 'log_set', reps: 8, rir: 0 }],
  ['fünf, noch zwei im Tank', BENCH, { kind: 'log_set', reps: 5, rir: 2 }],
  ['vier, Technik war unsauber', BENCH, { kind: 'log_set', reps: 4, technique: true }],
  ['Technik war schlecht', BENCH, { kind: 'technique' }],
  // ---- RIR allein ----
  ['zwei wären noch gegangen', BENCH, { kind: 'rir', rir: 2 }],
  ['nichts mehr', BENCH, { kind: 'rir', rir: 0 }],
  ['Keine mehr', BENCH, { kind: 'rir', rir: 0 }],
  ['noch drei im Tank', BENCH, { kind: 'rir', rir: 3 }],
  ['zwei in Reserve', BENCH, { kind: 'rir', rir: 2 }],
  ['zwei', RIRQ, { kind: 'rir', rir: 2 }],
  ['eine', RIRQ, { kind: 'rir', rir: 1 }],
  ['null', RIRQ, { kind: 'rir', rir: 0 }],
  ['3', RIRQ, { kind: 'rir', rir: 3 }],
  // ---- Gewicht ----
  ['Gewicht bleibt', REST, { kind: 'keep_weight' }],
  ['gleiches Gewicht', REST, { kind: 'keep_weight' }],
  ['Gewicht halten', REST, { kind: 'keep_weight' }],
  ['zweieinhalb Kilo mehr', REST, { kind: 'adjust_weight', delta: 2.5 }],
  ['fünf Kilo drauf', REST, { kind: 'adjust_weight', delta: 5 }],
  ['2,5 kg weniger', REST, { kind: 'adjust_weight', delta: -2.5 }],
  ['mach fünf Kilo leichter', REST, { kind: 'adjust_weight', delta: -5 }],
  ['geh auf achtzig', { ...BENCH, phase: 'rest' }, { kind: 'set_weight', load: 80 }],
  ['auf zweiundzwanzigeinhalb', REST, { kind: 'set_weight', load: 22.5 }],
  // ---- Zeit ----
  ['nur noch zwanzig Minuten', REST, { kind: 'time_left', minutes: 20 }],
  ['Ich hab noch 15 Minuten', REST, { kind: 'time_left', minutes: 15 }],
  ['bloss noch fünf Minuten', REST, { kind: 'time_left', minutes: 5 }],
  // ---- Pause ----
  ['zwei Minuten Pause', REST, { kind: 'rest_set', seconds: 120 }],
  ['Pause drei Minuten', REST, { kind: 'rest_set', seconds: 180 }],
  ['neunzig Sekunden Pause', REST, { kind: 'rest_set', seconds: 90 }],
  ['Pause verlängern', REST, { kind: 'rest_extend', seconds: 60 }],
  ['brauche mehr Pause', REST, { kind: 'rest_extend', seconds: 60 }],
  ['Pause überspringen', REST, { kind: 'rest_skip' }],
  ['bin bereit', REST, { kind: 'rest_skip' }],
  ['weiter', REST, { kind: 'rest_skip' }],
  // ---- Steuerung ----
  ['nächste Übung bitte', REST, { kind: 'next_exercise' }],
  ['Übung fertig', REST, { kind: 'next_exercise' }],
  ['Übung überspringen', REST, { kind: 'skip_exercise' }],
  ['überspringen', REST, { kind: 'skip_exercise' }],
  ['Übung ersetzen', REST, { kind: 'replace_exercise' }],
  ['andere Übung', REST, { kind: 'replace_exercise' }],
  ['Training beenden', REST, { kind: 'end_workout' }],
  ['beende das Training', REST, { kind: 'end_workout' }],
  ['Schluss für heute', REST, { kind: 'end_workout' }],
  ['ich bin fertig', REST, { kind: 'end_workout' }],
  ['Training unterbrechen', REST, { kind: 'pause_workout' }],
  ['pausieren', REST, { kind: 'pause_workout' }],
  ['weitermachen', REST, { kind: 'resume_workout' }],
  ['Training fortsetzen', REST, { kind: 'resume_workout' }],
  ['rückgängig', REST, { kind: 'undo' }],
  ['letzten Satz löschen', REST, { kind: 'undo' }],
  ['das war falsch', REST, { kind: 'undo' }],
  ['Korrektur: es waren sieben', REST, { kind: 'correct', reps: 7 }],
  ['Korrektur sieben mit zwanzig', REST, { kind: 'correct', reps: 7, load: 20 }],
  ['nein, sieben', REST, { kind: 'correct', reps: 7 }],
  // ---- Bestätigung ----
  ['ja', CONF, { kind: 'confirm' }],
  ['Ja, stimmt', CONF, { kind: 'confirm' }],
  ['genau', CONF, { kind: 'confirm' }],
  ['passt', CONF, { kind: 'confirm' }],
  ['nein', CONF, { kind: 'deny' }],
  ['stimmt nicht', CONF, { kind: 'deny' }],
  // ---- Sicherheit ----
  ['Meine Schulter tut weh', DIPS, { kind: 'pain', location: 'schulter' }],
  ['Schmerzen im Ellbogen', DIPS, { kind: 'pain', location: 'ellbogen' }],
  ['das zwickt im Knie', BENCH, { kind: 'pain', location: 'knie' }],
  ['Rücken tut weh', BENCH, { kind: 'pain', location: 'rücken' }],
  ['acht, aber die Schulter schmerzt', DIPS, { kind: 'pain', location: 'schulter' }],
  ['mir ist schwindlig', BENCH, { kind: 'symptom' }],
  ['Schwindel', BENCH, { kind: 'symptom' }],
  ['Brustschmerzen', BENCH, { kind: 'symptom' }],
  ['mir ist schlecht', BENCH, { kind: 'symptom' }],
  ['schwarz vor Augen', BENCH, { kind: 'symptom' }],
  ['keine Luft mehr', EMOM, { kind: 'breathing' }],
  // ---- EMOM ----
  ['zehn', EMOM, { kind: 'log_set', reps: 10, load: 0 }],
  ['acht', EMOM, { kind: 'log_set', reps: 8 }],
  ['neun', EMOM, { kind: 'log_set', reps: 9 }],
  ['acht, keine Luft mehr', EMOM, { kind: 'log_set', reps: 8 }],
  // ---- Diktat-Varianten / Grossschreibung / Satzzeichen ----
  ['ACHT MIT ZWANZIG KILO', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['8 Wiederholung mit 20 kg.', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['8 Wiederholungen mit 20 Kilogramm', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['Acht mal zwanzig', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['8 Reps mit 20', DIPS, { kind: 'log_set', reps: 8, load: 20 }],
  ['acht stück', DIPS, { kind: 'log_set', reps: 8 }],
  ['zwo', BENCH, { kind: 'log_set', reps: 2 }],
  ['Fünfundsiebzig Kilo, vier', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['vier Wiederholungen bei 75 kg', BENCH, { kind: 'log_set', reps: 4, load: 75 }],
  ['drü', BENCH, { kind: 'log_set', reps: 3 }],
  ['vier mit sibezg', BENCH, { kind: 'log_set', reps: 4, load: null, confirm: true }],
  // ---- Unsinn ----
  ['Wie spät ist es', BENCH, { kind: 'unknown', confirm: true }],
  ['', BENCH, { kind: 'unknown', confirm: true }],
];

function check(cmd: Command & Record<string, unknown>, needs: boolean, exp: Expect): string | null {
  if (cmd.kind !== exp.kind) return `kind ${cmd.kind} ≠ ${exp.kind}`;
  for (const [k, v] of Object.entries(exp)) {
    if (k === 'kind' || k === 'confirm') continue;
    if (JSON.stringify(cmd[k]) !== JSON.stringify(v)) return `${k}=${JSON.stringify(cmd[k])} ≠ ${JSON.stringify(v)}`;
  }
  if (exp.confirm != null && needs !== exp.confirm) return `Rückfrage ${needs} ≠ ${exp.confirm}`;
  return null;
}

describe('Zahlwörter', () => {
  it.each([
    ['fünfundsiebzig', 75], ['zweieinhalb', 2.5], ['zweiundzwanzigeinhalb', 22.5], ['hundertfünf', 105], ['einhundertzwanzig', 120], ['siebeneinhalb', 7.5], ['zwölfeinhalb', 12.5], ['zwo', 2], ['dreissig', 30], ['dreißig', 30], ['neunundneunzig', 99], ['77,5', 77.5], ['zwänzg', 20],
  ] as [string, number][])('%s → %d', (w, n) => expect(wordToNumber(w)).toBe(n));
});

describe('Sprachkorpus', () => {
  const failures: string[] = [];
  let ok = 0;
  // 'vier mit sibezg' (unbekanntes Mundartwort) ist absichtlich nicht vollständig auflösbar; erwartet: Satz mit 4 erkannt
  for (const [text, ctx, exp] of C) {
    const r = parse(text, ctx);
    const err = check(r.command as Command & Record<string, unknown>, r.needsConfirmation, exp);
    if (err) failures.push(`«${text}» [${ctx.phase}/${ctx.loadType}] → ${err} (normalisiert: «${r.normalized}»)`);
    else ok++;
  }
  const rate = ok / C.length;
  it(`Korpus mit ${C.length} Äusserungen: ≥ 95 % korrekt`, () => {
    mkdirSync('docs/generated', { recursive: true });
    writeFileSync('docs/generated/voice-corpus.md', `# Sprachkorpus (automatisch erzeugt)\n\n${ok}/${C.length} korrekt (${(rate * 100).toFixed(1)} %).\n\n${failures.length ? '## Abweichungen\n\n' + failures.map((f) => `- ${f}`).join('\n') : 'Keine Abweichungen.'}\n`);
    expect(rate, failures.join('\n')).toBeGreaterThanOrEqual(0.95);
  });
  it('Sicherheitsbefehle werden immer erkannt (100 %)', () => {
    const safety = C.filter(([, , e]) => e.kind === 'pain' || e.kind === 'symptom');
    for (const [text, ctx, exp] of safety) expect(parse(text, ctx).command.kind, text).toBe(exp.kind);
  });
  it('Parser antwortet in < 5 ms', () => {
    const t = performance.now();
    for (let i = 0; i < 200; i++) parse('vier mit siebenundsiebzig komma fünf, eine wäre noch gegangen', BENCH);
    expect((performance.now() - t) / 200).toBeLessThan(5);
  });
});

// ---------- Kontrollmenge: generierte Varianten ----------
const U = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
const T: Record<number, string> = { 10: 'zehn', 11: 'elf', 12: 'zwölf', 13: 'dreizehn', 14: 'vierzehn', 15: 'fünfzehn', 16: 'sechzehn', 17: 'siebzehn', 18: 'achtzehn', 19: 'neunzehn' };
const TENS_W = ['', '', 'zwanzig', 'dreissig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
function toWord(n: number): string {
  const half = n % 1 !== 0;
  const i = Math.floor(n);
  let w: string;
  if (i >= 100) w = 'hundert' + (i > 100 ? toWord(i - 100) : '');
  else if (i < 10) w = i === 1 ? 'ein' : U[i]!;
  else if (i < 20) w = T[i]!;
  else w = (i % 10 ? (i % 10 === 1 ? 'ein' : U[i % 10]) + 'und' : '') + TENS_W[Math.floor(i / 10)];
  if (i === 1 && !half) w = 'eins';
  return half ? w + 'einhalb' : w;
}
describe('Kontrollmenge (generiert)', () => {
  it('≥ 99 % über alle Kombinationen', () => {
    const loads = [20, 22.5, 47.5, 60, 62.5, 75, 77.5, 80, 82.5, 102.5, 105, 120];
    const pats = [
      (r: string, l: string) => `${r} mit ${l} Kilo`,
      (r: string, l: string) => `${r} Wiederholungen mit ${l}`,
      (r: string, l: string) => `${l} Kilo ${r} mal`,
      (r: string, l: string) => `${r} mal ${l}`,
      (r: string, l: string) => `${r} Wiederholungen, ${l} Kilo`,
    ];
    let ok = 0;
    let total = 0;
    const bad: string[] = [];
    for (let r = 1; r <= 20; r++)
      for (const l of loads)
        for (const p of pats)
          for (const words of [true, false]) {
            const rs = words ? (r === 1 ? 'eine' : toWord(r)) : String(r);
            const ls = words ? toWord(l) : String(l).replace('.', ',');
            const text = p(rs, ls);
            const res = parse(text, { ...BENCH, plannedLoad: l, targetReps: Math.max(1, r) });
            total++;
            const c = res.command as Command & { reps?: number; load?: number };
            if (c.kind === 'log_set' && c.reps === r && c.load === l) ok++;
            else if (bad.length < 15) bad.push(`${text} → ${JSON.stringify(c)}`);
          }
    expect(ok / total, bad.join('\n')).toBeGreaterThanOrEqual(0.99);
  });
});
