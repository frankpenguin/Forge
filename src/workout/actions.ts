/**
 * Aktionen: übersetzen Nutzerabsichten in Ereignisse. Rufen die Engine auf und speichern
 * deren Entscheidung im Ereignis. Keine Seiteneffekte – Persistenz übernimmt das Repository.
 */
import type { CoachDecision, EquipmentProfile, SetFlag, SetRecord, InputSource, DataQuality } from '../engine/types';
import { ENGINE_VERSION } from '../engine/types';
import { decideNextSet } from '../engine/setCoach';
import { getExercise } from '../engine/library';
import { loadOptions } from '../engine/units';
import { hasEquipment, replanRemaining, resolveExercise, warmupFor, label, type PlannedExercise } from '../engine/planner';
import { nextTarget } from '../engine/progression';
import { decideEmomRound, type EmomRoundResult } from '../engine/emom';
import { coreCompleted } from '../engine/cycle';
import type { History } from '../engine/history';
import { EXERCISES, trackKeyOf, TEMPLATE_BY_ID } from '../engine/library';
import { exerciseBasis, reduce, workSetsOf, type WorkoutEvent, type WorkoutState, toSessionRecord } from './machine';

export interface ActionCtx {
  now: number;
  uid: () => string;
  bodyweightKg: number | null;
  equipment: EquipmentProfile;
  history: History;
}

const base = (s: WorkoutState, c: ActionCtx) => ({ id: c.uid(), sessionId: s.sessionId, at: c.now });

export interface LogSetInput {
  reps: number | null;
  seconds?: number | null;
  /** undefined = geplantes Gewicht übernehmen */
  load?: number | null;
  rir?: number | null;
  flags?: SetFlag[];
  source: InputSource;
  quality?: DataQuality;
  note?: string;
}

export function logSet(s: WorkoutState, input: LogSetInput, c: ActionCtx): WorkoutEvent[] {
  const idx = s.current;
  const ex = s.exercises[idx];
  if (!ex || s.status !== 'active') return [];
  // Ohne Wiederholungen/Sekunden wird nichts gespeichert (keine erfundenen Daten)
  if ((input.reps == null || !Number.isFinite(input.reps)) && (input.seconds == null || !Number.isFinite(input.seconds))) return [];
  const exercise = getExercise(ex.plan.exerciseId);
  const done = workSetsOf(s, idx);
  const setNumber = done.length + 1;
  const prev = [...s.sets].sort((a, b) => b.timestamp - a.timestamp)[0];
  const load = input.load === undefined ? ex.load : input.load;
  const set: SetRecord = {
    id: c.uid(),
    sessionId: s.sessionId,
    exerciseId: exercise.id,
    trackKey: ex.plan.trackKey,
    exerciseIndex: idx,
    setNumber,
    type: 'work',
    loadType: exercise.loadType,
    targetLoad: ex.load,
    load: exercise.loadType === 'bodyweight' ? 0 : load,
    bodyweightKg: c.bodyweightKg,
    targetReps: ex.targets[done.length] ?? null,
    reps: exercise.measure === 'seconds' ? null : input.reps,
    seconds: exercise.measure === 'seconds' ? (input.seconds ?? input.reps) : null,
    rir: input.rir ?? null,
    restBeforeSec: prev && prev.exerciseIndex === idx ? Math.round((c.now - prev.timestamp) / 1000) : null,
    parentSetId: null,
    emomRound: null,
    emomWorkSec: null,
    timestamp: c.now,
    source: input.source,
    quality: input.quality ?? 'measured',
    flags: input.flags ?? [],
    note: input.note,
  };
  const d = decideNextSet({
    exercise,
    repMin: ex.plan.repMin,
    repMax: ex.plan.repMax,
    targets: ex.targets.length >= setNumber ? ex.targets : [...ex.targets, ...Array(setNumber - ex.targets.length).fill(ex.plan.repMin)],
    plannedLoad: ex.load,
    baseRestSec: ex.plan.restSec,
    setsDone: [...done, set],
    loadOptions: loadOptions(exercise, c.equipment),
    bodyweightKg: c.bodyweightKg,
    mode: s.plan.noIntraIncrease ? 'recovery' : s.plan.mode,
    intraIncreases: ex.intraIncreases,
    restExtended: ex.restExtended,
    painToday: s.painToday,
  });
  const decision: CoachDecision = {
    id: c.uid(),
    timestamp: c.now,
    level: 'set',
    sessionId: s.sessionId,
    context: { exerciseId: exercise.id, trackKey: ex.plan.trackKey, setNumber, plannedSets: ex.targets.length },
    input: { reps: set.reps, seconds: set.seconds, load: set.load, rir: set.rir, flags: set.flags },
    recommendation: { action: d.action, nextLoad: d.nextLoad, nextTarget: d.nextTarget, restSec: d.restSec },
    reasonCodes: d.reasonCodes,
    message: d.message,
    ruleVersion: ENGINE_VERSION,
    override: null,
    outcome: null,
  };
  const exerciseDone = d.action === 'end_exercise';
  const events: WorkoutEvent[] = [
    {
      ...base(s, c),
      type: 'SET_LOGGED',
      set,
      decision,
      next: {
        exerciseIndex: idx,
        load: d.nextLoad ?? ex.load,
        targets: d.targets,
        restSec: d.restSec,
        intraIncreases: d.intraIncreases,
        restExtended: d.restExtended,
        exerciseDone,
        askRir: d.askRir,
        stopSession: d.action === 'end_session_safety',
      },
    },
  ];
  if (d.action === 'end_session_safety') {
    const after = events.reduce<WorkoutState | null>((st, e) => reduce(st, e), s);
    if (after) events.push(...finish(after, c));
  } else if (d.action === 'stop_exercise_safety') events.push({ ...base(s, c), type: 'EXERCISE_STOPPED', exerciseIndex: idx, reason: 'pain' });
  else if (d.action === 'next_set' && d.restSec > 0) events.push({ ...base(s, c), type: 'REST_STARTED', seconds: d.restSec });
  else if (exerciseDone) {
    const nextEx = s.exercises.find((x, i) => i > idx && x.status === 'pending');
    if (nextEx) events.push({ ...base(s, c), type: 'REST_STARTED', seconds: Math.min(120, Math.max(60, nextEx.plan.restSec)) });
  }
  return events;
}

/** Dropsatz zum zuletzt erfassten Arbeitssatz ("acht ohne Zusatzgewicht hinterher"). */
export function logDrop(s: WorkoutState, input: { reps: number; load: number; source: InputSource }, c: ActionCtx): WorkoutEvent[] {
  const parent = [...s.sets].filter((x) => x.type === 'work').sort((a, b) => b.timestamp - a.timestamp)[0];
  if (!parent) return [];
  const set: SetRecord = { ...parent, id: c.uid(), type: 'drop', parentSetId: parent.id, load: input.load, targetLoad: null, targetReps: null, reps: input.reps, seconds: null, rir: null, restBeforeSec: 0, timestamp: Math.max(c.now, parent.timestamp + 1), source: input.source, quality: 'measured', flags: [], setNumber: parent.setNumber };
  return [{ ...base(s, c), type: 'SET_LOGGED', set, decision: null, next: null }];
}

export function addRir(s: WorkoutState, rir: number, c: ActionCtx): WorkoutEvent[] {
  const target = s.awaitRirFor ?? [...s.sets].filter((x) => x.type === 'work').sort((a, b) => b.timestamp - a.timestamp)[0]?.id;
  if (!target) return [];
  const ev: WorkoutEvent = { ...base(s, c), type: 'RIR_ADDED', setId: target, rir: Math.max(0, Math.min(5, Math.round(rir))) };
  return withRecompute(s, [ev], s.sets.find((x) => x.id === target), c);
}

/**
 * Nach Korrektur, Löschen oder RIR-Nachtrag den Übungszustand (Last, Ziele, Steigerungen)
 * aus den verbleibenden Sätzen neu berechnen – sonst bliebe z. B. eine durch einen Tippfehler
 * ausgelöste Steigerung bestehen.
 */
function withRecompute(s: WorkoutState, events: WorkoutEvent[], set: SetRecord | undefined, c: ActionCtx): WorkoutEvent[] {
  if (!set || set.type !== 'work') return events;
  const after = events.reduce<WorkoutState | null>((st, e) => reduce(st, e), s);
  if (!after) return events;
  const r = recomputeExercise(after, set.exerciseIndex, c);
  return r ? [...events, r] : events;
}

export function recomputeExercise(s: WorkoutState, idx: number, c: ActionCtx): WorkoutEvent | null {
  const ex = s.exercises[idx];
  if (!ex) return null;
  const exercise = getExercise(ex.plan.exerciseId);
  const sets = workSetsOf(s, idx);
  let load = sets[0]?.targetLoad ?? ex.plan.load;
  let targets = [...ex.plan.targets];
  let intra = 0;
  let restExtended = false;
  for (let k = 0; k < sets.length; k++) {
    const d = decideNextSet({
      exercise,
      repMin: ex.plan.repMin,
      repMax: ex.plan.repMax,
      targets: targets.length > k ? targets : [...targets, ...Array(k + 1 - targets.length).fill(ex.plan.repMin)],
      plannedLoad: load,
      baseRestSec: ex.plan.restSec,
      setsDone: sets.slice(0, k + 1),
      loadOptions: loadOptions(exercise, c.equipment),
      bodyweightKg: c.bodyweightKg,
      mode: s.plan.noIntraIncrease ? 'recovery' : s.plan.mode,
      intraIncreases: intra,
      restExtended,
      painToday: s.painToday,
    });
    if (d.nextLoad != null) load = d.nextLoad;
    targets = d.targets;
    intra = d.intraIncreases;
    restExtended = d.restExtended;
  }
  return { ...base(s, c), type: 'EXERCISE_STATE_SET', exerciseIndex: idx, load, targets, intraIncreases: intra, restExtended, basis: exerciseBasis(s, idx) };
}

export function lastSet(s: WorkoutState): SetRecord | undefined {
  return [...s.sets].sort((a, b) => b.timestamp - a.timestamp)[0];
}

export function correctLast(s: WorkoutState, patch: { reps?: number | null; load?: number | null; rir?: number | null }, c: ActionCtx): WorkoutEvent[] {
  const l = lastSet(s);
  if (!l) return [];
  const p: Record<string, unknown> = {};
  if (patch.reps != null) {
    if (l.seconds != null) p.seconds = patch.reps;
    else p.reps = patch.reps;
  }
  if (patch.load != null) p.load = patch.load;
  if (patch.rir != null) p.rir = patch.rir;
  return withRecompute(s, [{ ...base(s, c), type: 'SET_CORRECTED', setId: l.id, patch: p }], l, c);
}

export function undoLast(s: WorkoutState, c: ActionCtx): WorkoutEvent[] {
  const l = lastSet(s);
  if (!l) return [];
  return withRecompute(s, [{ ...base(s, c), type: 'SET_DELETED', setId: l.id }, ...(s.rest ? [{ ...base(s, c), type: 'REST_ENDED' as const }] : [])], l, c);
}

export function changeLoad(s: WorkoutState, change: { delta?: number; absolute?: number }, c: ActionCtx): WorkoutEvent[] {
  const ex = s.exercises[s.current];
  if (!ex) return [];
  const cur = ex.load ?? 0;
  const v = change.absolute ?? cur + (change.delta ?? 0);
  const nl = Math.max(0, Math.round(v * 100) / 100);
  // Relative Änderungen als Delta speichern: zwei schnelle Tipps ergeben zwei Schritte
  return [{ ...base(s, c), type: 'LOAD_CHANGED', exerciseIndex: s.current, load: nl, ...(change.absolute == null && change.delta != null ? { delta: change.delta } : {}), reason: 'user' }];
}

export function skipExercise(s: WorkoutState, c: ActionCtx, index = s.current): WorkoutEvent[] {
  if (index < 0) return [];
  return [{ ...base(s, c), type: 'EXERCISE_SKIPPED', exerciseIndex: index }];
}

export function selectExercise(s: WorkoutState, index: number, c: ActionCtx): WorkoutEvent[] {
  return [{ ...base(s, c), type: 'EXERCISE_SELECTED', exerciseIndex: index }];
}

/** Ersatzübungen für die aktuelle Übung (vorhandenes Equipment, eigene Progression). */
/**
 * Ersatzübungen. Standard: nur mit erfasstem Equipment. Mit `anyEquipment` zusätzlich Übungen für dieselbe
 * Muskelgruppe, deren Equipment nicht erfasst ist (z. B. behelfsmässige Gewichte) – markiert.
 */
export function replacementOptions(s: WorkoutState, c: ActionCtx, index = s.current, opts: { anyEquipment?: boolean } = {}): PlannedExercise[] {
  const ex = s.exercises[index];
  if (!ex) return [];
  const orig = getExercise(ex.plan.templateExerciseId);
  const current = getExercise(ex.plan.exerciseId);
  const ids = [...new Set([...current.alternatives, ...orig.alternatives, orig.id])].filter((id) => id !== current.id);
  const out: PlannedExercise[] = [];
  for (const id of ids) {
    const r = resolveExercise(id, c.equipment.items, []);
    if (!r || r.id === current.id || out.some((o) => o.exerciseId === r.id)) continue;
    const sameKind = r.loadType === orig.loadType && r.measure === orig.measure;
    const range: [number, number] = !sameKind && r.defaultRepRange ? r.defaultRepRange : [ex.plan.repMin, ex.plan.repMax];
    const tpl = s.plan.templateId ? TEMPLATE_BY_ID.get(s.plan.templateId) : undefined;
    const pr = tpl?.exercises.find((p) => p.exerciseId === ex.plan.templateExerciseId) ?? { exerciseId: r.id, sets: ex.plan.sets, minSets: ex.plan.minSets, repMin: range[0], repMax: range[1], restSec: ex.plan.restSec, role: ex.plan.role, priority: ex.plan.priority, intent: ex.plan.intent };
    const t = nextTarget({ prescription: { ...pr, sets: ex.plan.sets }, history: c.history, equipment: c.equipment, exerciseId: r.id, repRange: range });
    out.push({ ...ex.plan, exerciseId: r.id, trackKey: trackKeyOf(r.id, range[0], range[1]), repMin: range[0], repMax: range[1], targets: t.targets, load: t.load, target: t, substituted: true, warmup: warmupFor(r, t.load, ex.plan.role, c.equipment, true), notes: [`Ersatz für ${label(current)}`] });
  }
  if (!opts.anyEquipment) return out;
  const extra: PlannedExercise[] = [];
  for (const r of EXERCISES) {
    if (r.id === current.id || out.some((o) => o.exerciseId === r.id) || hasEquipment(r, c.equipment.items)) continue;
    if (!r.primary.some((m) => current.primary.includes(m))) continue;
    if (r.category !== current.category && !(r.category === 'compound' && current.category === 'compound')) continue;
    const range: [number, number] = r.defaultRepRange ?? [ex.plan.repMin, ex.plan.repMax];
    const pr = { exerciseId: r.id, sets: ex.plan.sets, minSets: ex.plan.minSets, repMin: range[0], repMax: range[1], restSec: ex.plan.restSec, role: ex.plan.role, priority: ex.plan.priority, intent: ex.plan.intent };
    const t = nextTarget({ prescription: pr, history: c.history, equipment: c.equipment, exerciseId: r.id, repRange: range });
    extra.push({ ...ex.plan, exerciseId: r.id, trackKey: trackKeyOf(r.id, range[0], range[1]), repMin: range[0], repMax: range[1], targets: t.targets, load: t.load, target: t, substituted: true, warmup: [], notes: [`Ersatz für ${label(current)}`, 'Equipment nicht im Profil'] });
  }
  return [...out, ...extra.slice(0, 8)];
}

export function replaceExercise(s: WorkoutState, replacement: PlannedExercise, c: ActionCtx, index = s.current): WorkoutEvent[] {
  return [{ ...base(s, c), type: 'EXERCISE_REPLACED', exerciseIndex: index, exercise: replacement }];
}

export function timeLeft(s: WorkoutState, minutes: number, c: ActionCtx): WorkoutEvent[] {
  const doneSets = s.exercises.map((_, i) => workSetsOf(s, i).length);
  const current = Math.max(0, s.current);
  // Bereits erledigte/übersprungene Übungen vor dem aktuellen Index belassen
  const r = replanRemaining({ ...s.plan, exercises: s.exercises.map((x) => ({ ...x.plan, load: x.load, targets: x.targets })) }, current, doneSets, minutes);
  const d = r.decisions[0]!;
  return [{ ...base(s, c), type: 'PLAN_REPLANNED', plan: r.plan, message: d.message, reasonCodes: d.reasonCodes }];
}

export function startRest(s: WorkoutState, seconds: number, c: ActionCtx): WorkoutEvent[] {
  return [{ ...base(s, c), type: 'REST_STARTED', seconds }];
}
export function adjustRest(s: WorkoutState, seconds: number, c: ActionCtx): WorkoutEvent[] {
  if (!s.rest) return startRest(s, seconds, c);
  return [{ ...base(s, c), type: 'REST_ADJUSTED', seconds: Math.max(0, seconds) }];
}
export function endRest(s: WorkoutState, c: ActionCtx): WorkoutEvent[] {
  return s.rest ? [{ ...base(s, c), type: 'REST_ENDED' }] : [];
}
export function pause(s: WorkoutState, c: ActionCtx): WorkoutEvent[] {
  return s.status === 'active' ? [{ ...base(s, c), type: 'PAUSED' }] : [];
}
export function resume(s: WorkoutState, c: ActionCtx): WorkoutEvent[] {
  return s.status === 'paused' ? [{ ...base(s, c), type: 'RESUMED' }] : [];
}

export function finish(s: WorkoutState, c: ActionCtx): WorkoutEvent[] {
  if (s.status !== 'active' && s.status !== 'paused') return [];
  const events: WorkoutEvent[] = [];
  if (s.status === 'paused') events.push({ ...base(s, c), type: 'RESUMED' });
  const hasSets = s.sets.some((x) => x.type === 'work' || x.type === 'emom');
  const allDone = s.emom ? s.emom.finished || s.emom.results.length >= s.emom.plan.rounds * s.emom.plan.slots.filter((x) => !x.rest).length : s.exercises.every((x) => x.status !== 'pending' && x.status !== 'active');
  const status = !hasSets ? 'abandoned' : allDone && s.exercises.every((x) => x.status !== 'skipped' && x.status !== 'stopped') ? 'completed' : 'partial';
  const core = s.emom ? hasSets : coreCompleted(toSessionRecord(s), s.sets);
  events.push({ ...base(s, c), type: 'SESSION_FINISHED', status, coreCompleted: core });
  return events;
}

// ---------------- EMOM ----------------
export function startEmom(s: WorkoutState, c: ActionCtx): WorkoutEvent[] {
  return s.emom && s.emom.startedAt == null ? [{ ...base(s, c), type: 'EMOM_STARTED' }] : [];
}

/** Nächstes Arbeitsintervall (Pausenminuten werden übersprungen). */
export function nextEmomInterval(s: WorkoutState): { interval: number; slotIndex: number } | null {
  if (!s.emom) return null;
  const slots = s.emom.plan.slots;
  const total = s.emom.plan.rounds * slots.length;
  let i = s.emom.results.length ? s.emom.results[s.emom.results.length - 1]!.interval + 1 : 0;
  while (i < total && slots[i % slots.length]!.rest) i++;
  return i < total ? { interval: i, slotIndex: i % slots.length } : null;
}

export function logEmomRound(s: WorkoutState, input: { reps: number; workSec?: number | null; flags?: SetFlag[]; source: InputSource }, c: ActionCtx): WorkoutEvent[] {
  if (!s.emom || s.emom.finished) return [];
  const nx = nextEmomInterval(s);
  if (!nx) return [];
  const slot = s.emom.plan.slots[nx.slotIndex]!;
  const ex = getExercise(slot.exerciseId);
  const result: EmomRoundResult = { interval: nx.interval, slotIndex: nx.slotIndex, exerciseId: slot.exerciseId, targetReps: s.emom.slotTargets[nx.slotIndex] ?? slot.targetReps, reps: input.reps, load: slot.load, workSec: input.workSec ?? null, flags: input.flags ?? [] };
  const d = decideEmomRound(s.emom.plan, s.emom.slotTargets, [...s.emom.results, result]);
  const set: SetRecord = {
    id: c.uid(), sessionId: s.sessionId, exerciseId: ex.id, trackKey: s.emom.plan.key, exerciseIndex: nx.slotIndex, setNumber: s.emom.results.length + 1, type: 'emom', loadType: ex.loadType,
    targetLoad: slot.load, load: slot.load, bodyweightKg: c.bodyweightKg, targetReps: result.targetReps, reps: input.reps, seconds: null, rir: null, restBeforeSec: null, parentSetId: null,
    emomRound: nx.interval, emomWorkSec: result.workSec, timestamp: c.now, source: input.source, quality: 'measured', flags: result.flags,
  };
  const events: WorkoutEvent[] = [{ ...base(s, c), type: 'EMOM_ROUND_LOGGED', result, set, slotTargets: d.slotTargets, message: d.message, stop: d.stop }];
  const after = { ...s.emom, results: [...s.emom.results, result] };
  const remaining = nextEmomInterval({ ...s, emom: after });
  if (!remaining || d.stop) events.push({ ...base(s, c), type: 'EMOM_FINISHED' });
  return events;
}
