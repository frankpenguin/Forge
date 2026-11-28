/**
 * Ebene B – Planung einer Einheit: Template wählen, Equipment auflösen, Ziele berechnen,
 * Aufwärmen planen, Dauer schätzen und an verfügbare Zeit anpassen.
 *
 * Zeit-Anpassung (Entscheidungstabelle TIME, PRD §8.4), Schritte bis der Plan passt:
 *  T1 optionale Übungen streichen                         PLAN_DROP_OPTIONAL
 *  T2 Zubehörübungen auf minSets                          PLAN_REDUCE_ACCESSORY_SETS
 *  T3 Zubehör paarweise als Supersatz                     PLAN_SUPERSET_ACCESSORIES
 *  T4 Zubehör streichen (niedrigste Priorität zuerst; geschützte zuletzt) PLAN_DROP_ACCESSORY
 *  T5 Sekundärübungen auf minSets                         PLAN_REDUCE_SECONDARY_SETS
 *  T6 Sekundärübungen streichen                           PLAN_DROP_SECONDARY
 *  T7 Hauptübungen auf minSets                            PLAN_REDUCE_PRIMARY_SETS
 *  T8 Passt die Hauptübung inkl. Aufwärmen nicht (oder ≤ 15 min) → EMOM statt schwerer Sätze PLAN_QUICK_EMOM
 */
import type { AthleteProfile, EquipmentId, EquipmentProfile, Exercise, ExercisePrescription, ReasonCode, SessionMode, WorkoutTemplate } from './types';
import { CYCLES, EXERCISE_BY_ID, TEMPLATE_BY_ID, getExercise, trackKeyOf } from './library';
import { nextTarget, type TrackTarget } from './progression';
import { chooseTemplate, GAP_LONG_DAYS, GAP_REENTRY_DAYS } from './cycle';
import { EMOM_PRESETS, emomKey, planEmom, type EmomPlan, type EmomRoundResult, type EmomSlot } from './emom';
import { fallbackStep, formatLoad, loadOptions, r2, snap } from './units';
import type { History } from './history';

export interface WarmupSet {
  load: number | null;
  reps: number;
}

export interface PlannedExercise {
  exerciseId: string;
  /** Übung laut Template (bei Ersatz abweichend) */
  templateExerciseId: string;
  trackKey: string;
  role: ExercisePrescription['role'];
  priority: number;
  intent: ExercisePrescription['intent'];
  sets: number;
  minSets: number;
  repMin: number;
  repMax: number;
  targets: number[];
  load: number | null;
  restSec: number;
  warmup: WarmupSet[];
  pairGroup: string | null;
  superset: boolean;
  optional: boolean;
  protected: boolean;
  target: TrackTarget;
  substituted: boolean;
  notes: string[];
}

export interface PlanDecision {
  reasonCodes: ReasonCode[];
  message: string;
}

export interface SessionPlan {
  templateId: string | null;
  name: string;
  mode: SessionMode;
  dayGoal: string;
  exercises: PlannedExercise[];
  emom: EmomPlan | null;
  estimatedMinutes: number;
  minutesAvailable: number;
  decisions: PlanDecision[];
  warnings: string[];
  /** Keine Steigerungen innerhalb der Einheit (Recovery, Deload, schlechte Tagesform) */
  noIntraIncrease: boolean;
}

export interface PlanContext {
  now: number;
  history: History;
  profile: AthleteProfile;
  equipment: EquipmentProfile;
  minutes: number;
  mode: SessionMode;
  templateId?: string | null;
  readiness?: number | null;
  /** vorherige EMOM-Ergebnisse je Schlüssel (für EMOM-Progression) */
  emomHistory?: Map<string, { plan: EmomPlan; results: EmomRoundResult[] }>;
}

// ---------------------------------------------------------------- Dauer
const GENERAL_WARMUP_MIN = 3;
const TRANSITION_SEC = 45;
const WARMUP_SET_SEC = 60;
const SEC_PER_REP = 3.5;
const SET_SETUP_SEC = 20;
export const QUICK_EMOM_THRESHOLD_MIN = 15;

function workSec(ex: Exercise, target: number): number {
  if (ex.measure === 'seconds') return target + 15;
  const reps = ex.measure === 'repsPerSide' ? target * 2 : target;
  return reps * SEC_PER_REP + SET_SETUP_SEC;
}

function exerciseSec(pe: PlannedExercise, sets = pe.sets): number {
  const ex = getExercise(pe.exerciseId);
  const t = pe.targets.slice(0, sets);
  const work = t.reduce((a, r) => a + workSec(ex, r), 0) + Math.max(0, sets - t.length) * workSec(ex, pe.repMax);
  return pe.warmup.length * WARMUP_SET_SEC + work + pe.restSec * Math.max(0, sets - 1);
}

/** Geschätzte Dauer in Minuten (inkl. allgemeinem Aufwärmen und Wechselzeiten). */
export function estimateMinutes(exercises: PlannedExercise[], emom: EmomPlan | null = null, generalWarmup = true): number {
  let sec = 0;
  if (emom) sec += emom.rounds * emom.slots.length * emom.intervalSec;
  const live = exercises;
  if (live.length || emom) sec += (generalWarmup ? GENERAL_WARMUP_MIN : 1) * 60;
  const seen = new Set<string>();
  for (const pe of live) {
    if (pe.superset && pe.pairGroup) {
      if (seen.has(pe.pairGroup)) continue;
      seen.add(pe.pairGroup);
      const group = live.filter((x) => x.superset && x.pairGroup === pe.pairGroup);
      const maxSets = Math.max(...group.map((g) => g.sets));
      const rest = Math.max(...group.map((g) => g.restSec));
      let s = 0;
      for (const g of group) s += exerciseSec(g) - g.restSec * Math.max(0, g.sets - 1);
      s += 30 * maxSets * (group.length - 1) + rest * Math.max(0, maxSets - 1);
      sec += s + TRANSITION_SEC;
      continue;
    }
    sec += exerciseSec(pe) + TRANSITION_SEC;
  }
  return Math.round((sec / 60) * 10) / 10;
}

// ---------------------------------------------------------------- Aufwärmen
export function warmupFor(ex: Exercise, load: number | null, role: ExercisePrescription['role'], equipment: EquipmentProfile | null, patternWarm: boolean): WarmupSet[] {
  if (!ex.needsRampUp || load == null) return [];
  if (role === 'accessory') return [];
  const opts = loadOptions(ex, equipment);
  const step = ex.incrementKg || fallbackStep(ex.loadType);
  if (ex.loadType === 'external') {
    const bar = equipment?.barbellKg ?? 20;
    const pct = patternWarm || role === 'secondary' ? [0.6, 0.8] : [0, 0.5, 0.7, 0.85];
    const reps = patternWarm || role === 'secondary' ? [5, 3] : [8, 5, 3, 1];
    const out: WarmupSet[] = [];
    pct.forEach((p, i) => {
      const l = p === 0 ? bar : Math.max(bar, snap(load * p, opts, 'nearest', step));
      if (l < load && !out.some((w) => w.load === l)) out.push({ load: l, reps: reps[i]! });
    });
    return out;
  }
  if (ex.loadType === 'added') {
    if (patternWarm || role === 'secondary') return load > 0 ? [{ load: 0, reps: 4 }] : [];
    const out: WarmupSet[] = [{ load: 0, reps: 5 }];
    if (load >= 10) out.push({ load: snap(load * 0.5, opts, 'nearest', step), reps: 3 });
    return out;
  }
  return [];
}

// ---------------------------------------------------------------- Equipment
export function hasEquipment(ex: Exercise, items: EquipmentId[]): boolean {
  return ex.requires.every((r) => items.includes(r));
}

/** Ersatzübung suchen (Breitensuche über Alternativen, max. Tiefe 3). */
export function resolveExercise(id: string, items: EquipmentId[], excluded: string[]): Exercise | null {
  const queue: [string, number][] = [[id, 0]];
  const seen = new Set<string>();
  while (queue.length) {
    const [cur, depth] = queue.shift()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const ex = EXERCISE_BY_ID.get(cur);
    if (!ex) continue;
    if (hasEquipment(ex, items) && !excluded.includes(cur)) return ex;
    if (depth < 3) for (const a of ex.alternatives) queue.push([a, depth + 1]);
  }
  return null;
}

// ---------------------------------------------------------------- Planung
const DAY = 86_400_000;

export function planSession(ctx: PlanContext): SessionPlan {
  const decisions: PlanDecision[] = [];
  const warnings: string[] = [];
  const mode = ctx.mode;
  const structure = mode === 'vacation' ? 'vacation' : ctx.profile.structure;

  // Template wählen
  let template: WorkoutTemplate | undefined;
  let daysSinceLast: number | null = null;
  if (ctx.templateId) {
    template = TEMPLATE_BY_ID.get(ctx.templateId);
    const last = ctx.history.sessions.filter((s) => s.status === 'completed' || s.status === 'partial').sort((a, b) => b.startedAt - a.startedAt)[0];
    daysSinceLast = last ? Math.floor((ctx.now - (last.endedAt ?? last.startedAt)) / DAY) : null;
  } else {
    const choice = chooseTemplate(ctx.history, structure, ctx.now);
    template = TEMPLATE_BY_ID.get(choice.templateId);
    daysSinceLast = choice.daysSinceLast;
    decisions.push({ reasonCodes: choice.reasonCodes, message: choice.message });
  }
  if (!template) throw new Error('Kein Template gefunden');

  const items: EquipmentId[] = mode === 'bodyweight' ? ctx.equipment.items.filter((i) => ['pullup_bar', 'rings', 'jump_rope', 'pushup_handles', 'low_bar', 'dip_station', 'bands'].includes(i)) : ctx.equipment.items;
  const recoveryLike = mode === 'recovery' || mode === 'deload';
  const lowReadiness = ctx.readiness != null && ctx.readiness <= 2;

  // EMOM direkt gewählt oder Zeit sehr knapp
  if (mode === 'emom' || (ctx.minutes <= QUICK_EMOM_THRESHOLD_MIN && mode !== 'custom')) {
    return quickEmomPlan(ctx, template, items, decisions, warnings, mode === 'emom' ? 'emom' : 'quick');
  }

  // Übungen auflösen und Ziele berechnen
  const exercises: PlannedExercise[] = [];
  const warmPatterns = new Set<string>();
  const used: string[] = [];
  // Übungen, die im Template selbst vorkommen und verfügbar sind, bleiben ihrem eigenen Slot vorbehalten
  const reserved = template.exercises.map((p) => p.exerciseId).filter((id) => hasEquipment(getExercise(id), items));
  for (const pr of template.exercises) {
    // Keine Übung doppelt: bereits eingeplante und reservierte Übungen werden für andere Slots ausgeschlossen
    const resolved = resolveExercise(pr.exerciseId, items, [...ctx.profile.excludedExerciseIds, ...used, ...reserved.filter((r) => r !== pr.exerciseId)]);
    if (resolved) used.push(resolved.id);
    const orig = getExercise(pr.exerciseId);
    if (!resolved) {
      decisions.push({ reasonCodes: ['PLAN_EQUIPMENT_DROP'], message: `${orig.name} entfällt: kein passendes Equipment.` });
      continue;
    }
    const substituted = resolved.id !== pr.exerciseId;
    const sameKind = resolved.loadType === orig.loadType && resolved.measure === orig.measure;
    const repRange: [number, number] = substituted && !sameKind && resolved.defaultRepRange ? resolved.defaultRepRange : [pr.repMin, pr.repMax];
    const target = nextTarget({ prescription: pr, history: ctx.history, equipment: ctx.equipment, exerciseId: resolved.id, repRange });
    if (substituted) decisions.push({ reasonCodes: ['PLAN_EQUIPMENT_SUBSTITUTE'], message: `${orig.name} → ${label(resolved)} (Equipment). Eigene Progression ${repRange[0]}–${repRange[1]}.` });
    let load = target.load;
    let sets = target.sets;
    let targets = [...target.targets];
    const notes: string[] = [];
    const opts = loadOptions(resolved, ctx.equipment);
    const step = resolved.incrementKg || fallbackStep(resolved.loadType);

    // Wiedereinstieg nach Pause
    if (daysSinceLast != null && daysSinceLast >= GAP_REENTRY_DAYS && load != null && load > 0 && resolved.loadType !== 'bodyweight') {
      const f = daysSinceLast >= GAP_LONG_DAYS ? 0.85 : 0.9;
      load = snap(load * f, opts, 'down', step);
      if (daysSinceLast >= GAP_LONG_DAYS) sets = Math.max(pr.minSets, sets - 1);
      targets = Array.from({ length: sets }, () => repRange[0]);
      notes.push(`Wiedereinstieg: ${Math.round((1 - f) * 100)} % leichter.`);
    }
    // Recovery / Deload
    if (recoveryLike) {
      if (load != null && load > 0 && resolved.loadType !== 'bodyweight') load = snap(load * 0.9, opts, 'down', step);
      sets = mode === 'deload' ? Math.max(1, Math.ceil(sets / 2)) : Math.max(1, sets - 1);
      targets = Array.from({ length: sets }, () => repRange[0]);
      notes.push(mode === 'deload' ? 'Entlastung: halbes Volumen, 10 % leichter, 3 Wdh. Reserve.' : 'Recovery: weniger Sätze, 10 % leichter.');
    } else if (lowReadiness) {
      sets = Math.max(pr.minSets, sets - (pr.role === 'primary' ? 1 : 0));
      targets = Array.from({ length: sets }, () => repRange[0]);
      notes.push('Tagesform tief: Ziel Untergrenze, keine Steigerung.');
    }
    if (targets.length !== sets) targets = Array.from({ length: sets }, (_, i) => targets[i] ?? targets[targets.length - 1] ?? repRange[0]);

    const patternWarm = warmPatterns.has(resolved.pattern);
    const warmup = warmupFor(resolved, load, pr.role, ctx.equipment, patternWarm);
    warmPatterns.add(resolved.pattern);
    exercises.push({
      exerciseId: resolved.id,
      templateExerciseId: pr.exerciseId,
      trackKey: trackKeyOf(resolved.id, repRange[0], repRange[1]),
      role: pr.role,
      priority: pr.priority,
      intent: pr.intent,
      sets,
      minSets: Math.min(pr.minSets, sets),
      repMin: repRange[0],
      repMax: repRange[1],
      targets,
      load: load == null ? null : r2(load),
      restSec: pr.restSec,
      warmup,
      pairGroup: pr.pairGroup ?? null,
      superset: false,
      optional: !!pr.optional,
      protected: ctx.profile.protectedExerciseIds.includes(resolved.id) || ctx.profile.protectedExerciseIds.includes(pr.exerciseId),
      target,
      substituted,
      notes,
    });
  }
  if (recoveryLike) decisions.push({ reasonCodes: [mode === 'deload' ? 'PLAN_DELOAD' : 'PLAN_RECOVERY'], message: mode === 'deload' ? 'Entlastungseinheit.' : 'Recovery-Einheit.' });
  if (lowReadiness && !recoveryLike) decisions.push({ reasonCodes: ['PLAN_READINESS_LOW'], message: 'Tagesform tief: konservative Ziele, keine Steigerung innerhalb der Einheit.' });
  if (daysSinceLast != null && daysSinceLast >= GAP_REENTRY_DAYS) decisions.push({ reasonCodes: ['PLAN_REENTRY_AFTER_GAP'], message: `${daysSinceLast} Tage seit dem letzten Training: Lasten reduziert.` });

  // Zeit
  const fitted = fitToTime(exercises, ctx.minutes);
  decisions.push(...fitted.decisions);
  if (fitted.needsEmom) {
    return quickEmomPlan(ctx, template, items, decisions, warnings, 'quick');
  }
  const final = fitted.exercises;
  const est = estimateMinutes(final);
  if (est > ctx.minutes + 0.5) warnings.push(`Geschätzt ${Math.round(est)} min statt ${ctx.minutes} min.`);
  return {
    templateId: template.id,
    name: template.name,
    mode: mode === 'auto' ? 'regular' : mode,
    dayGoal: dayGoal(final),
    exercises: final,
    emom: null,
    estimatedMinutes: est,
    minutesAvailable: ctx.minutes,
    decisions,
    warnings,
    noIntraIncrease: recoveryLike || lowReadiness,
  };
}

export interface FitResult {
  exercises: PlannedExercise[];
  decisions: PlanDecision[];
  needsEmom: boolean;
}

/** Plan an verfügbare Minuten anpassen (T1–T8). Verändert die Eingabe nicht. */
function fitCore(input: PlannedExercise[], minutes: number, opts: { generalWarmup?: boolean } = {}): FitResult {
  let ex = input.map((e) => ({ ...e, targets: [...e.targets] }));
  const decisions: PlanDecision[] = [];
  const gw = opts.generalWarmup ?? true;
  const fits = () => estimateMinutes(ex, null, gw) <= minutes + 0.01;
  if (fits()) {
    decisions.push({ reasonCodes: ['PLAN_FITS'], message: `Passt in ${minutes} min (geschätzt ${Math.round(estimateMinutes(ex, null, gw))} min).` });
    return { exercises: ex, decisions, needsEmom: false };
  }
  const log = (code: ReasonCode, msg: string) => decisions.push({ reasonCodes: [code], message: msg });
  const byPrioDesc = (a: PlannedExercise, b: PlannedExercise) => b.priority - a.priority;

  // T1
  const opt = ex.filter((e) => e.optional);
  if (opt.length) {
    ex = ex.filter((e) => !e.optional);
    log('PLAN_DROP_OPTIONAL', `Optional gestrichen: ${opt.map((e) => label(getExercise(e.exerciseId))).join(', ')}.`);
    if (fits()) return { exercises: ex, decisions, needsEmom: false };
  }
  // T2
  for (const e of ex.filter((x) => x.role === 'accessory' && x.sets > x.minSets)) {
    e.sets = e.minSets;
    e.targets = e.targets.slice(0, e.sets);
  }
  if (decisions.length === 0 || !fits()) log('PLAN_REDUCE_ACCESSORY_SETS', 'Ergänzungsübungen auf Mindestsätze.');
  if (fits()) return { exercises: ex, decisions, needsEmom: false };
  // T3
  const groups = new Map<string, PlannedExercise[]>();
  for (const e of ex) if (e.role === 'accessory' && e.pairGroup) groups.set(e.pairGroup, [...(groups.get(e.pairGroup) ?? []), e]);
  let paired = false;
  for (const g of groups.values())
    if (g.length >= 2) {
      g.forEach((e) => (e.superset = true));
      paired = true;
    }
  if (paired) {
    log('PLAN_SUPERSET_ACCESSORIES', 'Ergänzungsübungen als Supersatz.');
    if (fits()) return { exercises: ex, decisions, needsEmom: false };
  }
  // T4
  for (const e of ex.filter((x) => x.role === 'accessory').sort((a, b) => Number(a.protected) - Number(b.protected) || byPrioDesc(a, b))) {
    ex = ex.filter((x) => x !== e);
    log('PLAN_DROP_ACCESSORY', `Gestrichen: ${label(getExercise(e.exerciseId))}.`);
    if (fits()) return { exercises: ex, decisions, needsEmom: false };
  }
  // T5
  let reduced = false;
  for (const e of ex.filter((x) => x.role === 'secondary' && x.sets > x.minSets)) {
    e.sets = e.minSets;
    e.targets = e.targets.slice(0, e.sets);
    reduced = true;
  }
  if (reduced) {
    log('PLAN_REDUCE_SECONDARY_SETS', 'Sekundärübungen auf Mindestsätze.');
    if (fits()) return { exercises: ex, decisions, needsEmom: false };
  }
  // T6
  for (const e of ex.filter((x) => x.role === 'secondary').sort((a, b) => Number(a.protected) - Number(b.protected) || byPrioDesc(a, b))) {
    ex = ex.filter((x) => x !== e);
    log('PLAN_DROP_SECONDARY', `Gestrichen: ${label(getExercise(e.exerciseId))}.`);
    if (fits()) return { exercises: ex, decisions, needsEmom: false };
  }
  // T7
  for (const e of ex.filter((x) => x.role === 'primary' && x.sets > x.minSets)) {
    e.sets = e.minSets;
    e.targets = e.targets.slice(0, e.sets);
  }
  log('PLAN_REDUCE_PRIMARY_SETS', 'Hauptübungen auf Mindestsätze.');
  if (fits()) return { exercises: ex, decisions, needsEmom: false };
  // Mehrere Hauptübungen (Ganzkörper): niedrigste Priorität streichen, solange eine bleibt
  for (const e of ex.filter((x) => x.role === 'primary').sort(byPrioDesc)) {
    if (ex.length <= 1) break;
    ex = ex.filter((x) => x !== e);
    log('PLAN_DROP_SECONDARY', `Gestrichen: ${label(getExercise(e.exerciseId))}.`);
    if (fits()) return { exercises: ex, decisions, needsEmom: false };
  }
  // T8
  log('PLAN_QUICK_EMOM', 'Zu wenig Zeit für schwere Sätze mit ausreichendem Aufwärmen: EMOM statt schwerer Sätze.');
  return { exercises: ex, decisions, needsEmom: true };
}

/**
 * Plan an verfügbare Minuten anpassen (T1–T8) und danach Restzeit auffüllen (T9):
 * gestrichene Übungen werden in Prioritätsreihenfolge mit reduzierten Sätzen
 * (Sekundär 2, Zubehör 1) wieder aufgenommen, solange der Plan in die Zeit passt.
 */
export function fitToTime(input: PlannedExercise[], minutes: number, opts: { generalWarmup?: boolean } = {}): FitResult {
  const r = fitCore(input, minutes, opts);
  if (r.needsEmom) return r;
  const gw = opts.generalWarmup ?? true;
  const kept = new Set(r.exercises.map((e) => e.trackKey));
  let ex = [...r.exercises];
  const dropped = input.filter((e) => !kept.has(e.trackKey) && !e.optional).sort((a, b) => a.priority - b.priority);
  const added: string[] = [];
  for (const d of dropped) {
    const sets = d.role === 'accessory' ? 1 : Math.min(2, d.sets);
    const cand = { ...d, sets, minSets: Math.min(d.minSets, sets), targets: d.targets.slice(0, sets), superset: false };
    const trial = [...ex, cand].sort((a, b) => input.indexOf(input.find((x) => x.trackKey === a.trackKey)!) - input.indexOf(input.find((x) => x.trackKey === b.trackKey)!));
    if (estimateMinutes(trial, null, gw) <= minutes + 0.01) {
      ex = trial;
      added.push(`${label(getExercise(d.exerciseId))} ${sets}×`);
    }
  }
  if (added.length) r.decisions.push({ reasonCodes: ['PLAN_BACKFILL'], message: `Restzeit genutzt: ${added.join(', ')}.` });
  return { ...r, exercises: ex };
}

/** Kurzeinheit als EMOM zum Schwerpunkt des fälligen Templates. */
function quickEmomPlan(ctx: PlanContext, template: WorkoutTemplate, items: EquipmentId[], decisions: PlanDecision[], warnings: string[], mode: SessionMode): SessionPlan {
  const focus = template.id.startsWith('push') ? 'push' : template.id.startsWith('pull') ? 'pull' : template.id.startsWith('legs') ? 'legs' : template.id === 'vac_lower' ? 'legs' : template.id === 'vac_upper' ? 'push' : 'push';
  const preset = EMOM_PRESETS[focus]!;
  // Slots auf vorhandenes Equipment abbilden; schwere Langhantel-Slots im Quick-Modus durch Körpergewicht ersetzen
  const slots: EmomSlot[] = [];
  for (const s of preset.slots) {
    if (s.rest) {
      slots.push(s);
      continue;
    }
    let ex = resolveExercise(s.exerciseId, items, ctx.profile.excludedExerciseIds);
    if (ex && ex.needsRampUp && ex.loadType === 'external') ex = resolveExercise(ex.alternatives[ex.alternatives.length - 1] ?? '', items, ctx.profile.excludedExerciseIds) ?? null;
    if (ex) slots.push({ exerciseId: ex.id, targetReps: ex.id === s.exerciseId ? s.targetReps : 0, load: ex.loadType === 'bodyweight' ? 0 : ex.loadType === 'added' ? 0 : s.load });
  }
  const live = slots.filter((s) => !s.rest);
  const usable = live.length ? slots : [{ exerciseId: 'pushup', targetReps: 12, load: 0 }];
  const available = Math.max(4, ctx.minutes - 2); // 2 min allgemeines Aufwärmen
  const key = emomKey(usable, 60);
  const prev = ctx.emomHistory?.get(key) ?? null;
  const emom = planEmom({ name: preset.name, slots: usable, rounds: preset.rounds, maxRounds: preset.maxRounds }, available, 60, prev);
  const est = 2 + (emom.rounds * emom.slots.length * emom.intervalSec) / 60;
  if (!decisions.some((d) => d.reasonCodes.includes('PLAN_QUICK_EMOM'))) decisions.push({ reasonCodes: ['PLAN_QUICK_EMOM'], message: `${ctx.minutes} min: ${emom.name} statt schwerer Sätze (kein Zeitdruck beim Aufwärmen).` });
  return {
    templateId: template.id,
    name: emom.name,
    mode,
    dayGoal: `${emom.name}: ${emom.rounds} Runden, ${emom.slots.filter((s) => !s.rest).map((s) => `${getExercise(s.exerciseId).name} ${s.targetReps}`).join(' / ')}`,
    exercises: [],
    emom,
    estimatedMinutes: Math.round(est * 10) / 10,
    minutesAvailable: ctx.minutes,
    decisions,
    warnings,
    noIntraIncrease: false,
  };
}

export function label(ex: Exercise): string {
  return ex.variant ? `${ex.name} (${ex.variant})` : ex.name;
}

/** Kompaktes Tagesziel aus Haupt- und erster Sekundärübung. */
export function dayGoal(exs: PlannedExercise[]): string {
  const top = [...exs].sort((a, b) => a.priority - b.priority).slice(0, 2);
  return top
    .map((pe) => {
      const ex = getExercise(pe.exerciseId);
      const codes = pe.target.reasonCodes;
      const l = ex.loadType === 'bodyweight' ? '' : `${formatLoad(ex.loadType, pe.load)} × `;
      const t = `${l}${pe.targets.join('/')}${ex.measure === 'seconds' ? ' s' : ''}`;
      if (codes.includes('PROG_LOAD_UP')) return `${ex.name} steigern: ${t}`;
      if (codes.includes('PROG_HOLD_MISS') || codes.includes('PROG_LOAD_DOWN_REPEATED_MISS') || codes.includes('PROG_PARTIAL_HOLD')) return `${ex.name} stabilisieren: ${t}`;
      return `${ex.name}: ${t}`;
    })
    .join(' · ');
}

/**
 * Restplanung während des Trainings ("Ich habe nur noch zehn Minuten").
 * `doneSets` = bereits erledigte Arbeitssätze je Übungsindex. Die laufende Übung ist aufgewärmt.
 */
export function replanRemaining(plan: SessionPlan, currentIndex: number, doneSets: number[], minutesLeft: number): { plan: SessionPlan; decisions: PlanDecision[] } {
  const remaining: PlannedExercise[] = [];
  plan.exercises.forEach((pe, i) => {
    if (i < currentIndex) return;
    const done = doneSets[i] ?? 0;
    const left = pe.sets - done;
    if (left <= 0) return;
    const warmup = i === currentIndex && done > 0 ? [] : pe.warmup;
    // Laufende Übung: bereits erledigte Sätze zählen auf minSets an
    // Unter Zeitdruck mitten im Training: lieber reduziertes Volumen als gar keines
    const floor = pe.role === 'secondary' ? Math.min(2, pe.minSets) : pe.role === 'accessory' ? 1 : pe.minSets;
    const minLeft = Math.max(i === currentIndex ? Math.max(0, pe.minSets - done) : floor, 1);
    remaining.push({ ...pe, sets: left, minSets: Math.min(minLeft, left), targets: pe.targets.slice(done), warmup, priority: i === currentIndex ? 0 : pe.priority });
  });
  const fit = fitToTime(remaining, minutesLeft, { generalWarmup: false });
  if (fit.needsEmom) {
    // Laufende Übung so weit wie möglich behalten, Rest streichen
    const cur = remaining.find((r) => r.priority === 0);
    const kept: PlannedExercise[] = [];
    if (cur) {
      const perSet = (exerciseSec({ ...cur, warmup: [] }, 2) - exerciseSec({ ...cur, warmup: [] }, 1)) / 60;
      const n = Math.max(0, Math.min(cur.sets, Math.floor(minutesLeft / Math.max(perSet, 0.5))));
      if (n > 0) kept.push({ ...cur, sets: n, targets: cur.targets.slice(0, n) });
    }
    const decisions: PlanDecision[] = [{ reasonCodes: ['TIME_CUT_SETS'], message: remainingText(minutesLeft, kept) }];
    const head = plan.exercises.slice(0, currentIndex);
    const doneCur = doneSets[currentIndex] ?? 0;
    const origCur = plan.exercises[currentIndex];
    return { plan: { ...plan, exercises: [...head, ...kept.map((k) => ({ ...k, sets: k.sets + doneCur, targets: [...(origCur?.targets.slice(0, doneCur) ?? []), ...k.targets] }))], estimatedMinutes: estimateMinutes(kept, null, false) }, decisions };
  }
  const head = plan.exercises.slice(0, currentIndex);
  const merged = fit.exercises.map((pe) => {
    const idx = plan.exercises.findIndex((x) => x.trackKey === pe.trackKey);
    const done = doneSets[idx] ?? 0;
    const orig = plan.exercises[idx]!;
    return { ...orig, sets: pe.sets + done, targets: [...orig.targets.slice(0, done), ...pe.targets], superset: pe.superset };
  });
  return {
    plan: { ...plan, exercises: [...head, ...merged], estimatedMinutes: estimateMinutes(fit.exercises, null, false) },
    decisions: [{ reasonCodes: ['TIME_CUT_SETS', ...fit.decisions.flatMap((d) => d.reasonCodes)], message: remainingText(minutesLeft, fit.exercises) }],
  };
}

/** Kurzer, sprechbarer Restplan: "Noch 10 min: Bankdrücken 2 Sätze, Dips 2 Sätze." */
function remainingText(minutes: number, exs: PlannedExercise[]): string {
  if (exs.length === 0) return `Noch ${minutes} min: Training sauber beenden.`;
  const parts = exs.map((e) => `${getExercise(e.exerciseId).name} ${e.sets} ${e.sets === 1 ? 'Satz' : 'Sätze'}`);
  return `Noch ${minutes} min: ${parts.join(', ')}. Danach Schluss.`;
}

export const allCycles = CYCLES;
