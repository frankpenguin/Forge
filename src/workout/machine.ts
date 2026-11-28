/**
 * Workout State Machine mit Event Sourcing.
 *
 * Jede Nutzeraktion erzeugt ein unveränderliches Ereignis (WorkoutEvent). Der Zustand wird
 * ausschliesslich durch `reduce` aus der Ereignisfolge berechnet. Ereignisse werden vor jeder
 * Anzeige persistiert; nach Absturz/Neustart wird der Zustand durch erneutes Abspielen
 * wiederhergestellt. Engine-Entscheidungen werden als Teil des Ereignisses gespeichert,
 * damit die Wiedergabe auch nach Engine-Updates identisch bleibt.
 *
 * Zustände:  active ⇄ paused → completed | partial | abandoned
 * Teilzustände in active: Übung i, Satz j, Pause (rest != null), Warten auf RIR (awaitRir),
 *                         EMOM (emom != null).
 */
import type { CoachDecision, ReasonCode, SessionRecord, SetRecord } from '../engine/types';
import type { PlannedExercise, SessionPlan } from '../engine/planner';
import type { EmomPlan, EmomRoundResult } from '../engine/emom';

export type WorkoutEvent = { id: string; sessionId: string; at: number } & (
  | { type: 'SESSION_STARTED'; plan: SessionPlan; equipmentProfileId: string; readiness: number | null }
  | { type: 'SET_LOGGED'; set: SetRecord; decision: CoachDecision | null; next: NextState | null }
  | { type: 'SET_CORRECTED'; setId: string; patch: Partial<Pick<SetRecord, 'reps' | 'seconds' | 'load' | 'rir' | 'flags' | 'note'>> }
  | { type: 'SET_DELETED'; setId: string }
  | { type: 'RIR_ADDED'; setId: string; rir: number }
  | { type: 'LOAD_CHANGED'; exerciseIndex: number; load: number; delta?: number; reason: 'user' | 'voice' }
  /** Übungszustand nach Korrektur/Löschen/RIR neu berechnet (Engine erneut angewandt) */
  | { type: 'EXERCISE_STATE_SET'; exerciseIndex: number; load: number | null; targets: number[]; intraIncreases: number; restExtended: boolean; basis: string }
  | { type: 'EXERCISE_SKIPPED'; exerciseIndex: number }
  | { type: 'EXERCISE_REPLACED'; exerciseIndex: number; exercise: PlannedExercise }
  | { type: 'EXERCISE_SELECTED'; exerciseIndex: number }
  | { type: 'EXERCISE_STOPPED'; exerciseIndex: number; reason: 'pain' | 'user' }
  | { type: 'REST_STARTED'; seconds: number }
  | { type: 'REST_ADJUSTED'; seconds: number }
  | { type: 'REST_ENDED' }
  | { type: 'PLAN_REPLANNED'; plan: SessionPlan; message: string; reasonCodes: ReasonCode[] }
  | { type: 'EMOM_STARTED' }
  | { type: 'EMOM_ROUND_LOGGED'; result: EmomRoundResult; set: SetRecord; slotTargets: number[]; message: string; stop: boolean }
  | { type: 'EMOM_FINISHED' }
  | { type: 'PAUSED' }
  | { type: 'RESUMED' }
  | { type: 'SESSION_FINISHED'; status: 'completed' | 'partial' | 'abandoned'; coreCompleted: boolean }
);

/** Folgezustand für eine Übung nach einer Satzentscheidung */
export interface NextState {
  exerciseIndex: number;
  load: number | null;
  targets: number[];
  restSec: number;
  intraIncreases: number;
  restExtended: boolean;
  exerciseDone: boolean;
  askRir: boolean;
  stopSession: boolean;
}

export interface ExerciseState {
  plan: PlannedExercise;
  load: number | null;
  targets: number[];
  intraIncreases: number;
  restExtended: boolean;
  status: 'pending' | 'active' | 'done' | 'skipped' | 'stopped';
}

export interface WorkoutState {
  sessionId: string;
  startedAt: number;
  endedAt: number | null;
  plan: SessionPlan;
  equipmentProfileId: string;
  readiness: number | null;
  status: SessionRecord['status'];
  coreCompleted: boolean;
  exercises: ExerciseState[];
  current: number;
  sets: SetRecord[];
  rest: { startedAt: number; endsAt: number; seconds: number } | null;
  pausedAt: number | null;
  pausedMs: number;
  painToday: boolean;
  awaitRirFor: string | null;
  lastMessage: string | null;
  lastReasonCodes: ReasonCode[];
  decisions: CoachDecision[];
  emom: { plan: EmomPlan; startedAt: number | null; results: EmomRoundResult[]; slotTargets: number[]; finished: boolean } | null;
  appliedEventIds: Set<string>;
}

function firstOpen(exs: ExerciseState[], from = 0): number {
  for (let i = from; i < exs.length; i++) if (exs[i]!.status === 'pending' || exs[i]!.status === 'active') return i;
  for (let i = 0; i < from; i++) if (exs[i]!.status === 'pending' || exs[i]!.status === 'active') return i;
  return -1;
}

export function reduce(state: WorkoutState | null, e: WorkoutEvent): WorkoutState | null {
  if (e.type === 'SESSION_STARTED') {
    if (state) return state; // nur einmal
    return {
      sessionId: e.sessionId,
      startedAt: e.at,
      endedAt: null,
      plan: e.plan,
      equipmentProfileId: e.equipmentProfileId,
      readiness: e.readiness,
      status: 'active',
      coreCompleted: false,
      exercises: e.plan.exercises.map((p, i) => ({ plan: p, load: p.load, targets: [...p.targets], intraIncreases: 0, restExtended: false, status: i === 0 ? 'active' : 'pending' })),
      current: e.plan.exercises.length ? 0 : -1,
      sets: [],
      rest: null,
      pausedAt: null,
      pausedMs: 0,
      painToday: false,
      awaitRirFor: null,
      lastMessage: null,
      lastReasonCodes: [],
      decisions: [],
      emom: e.plan.emom ? { plan: e.plan.emom, startedAt: null, results: [], slotTargets: e.plan.emom.slots.map((s) => s.targetReps), finished: false } : null,
      appliedEventIds: new Set([e.id]),
    };
  }
  if (!state || e.sessionId !== state.sessionId) return state;
  if (state.appliedEventIds.has(e.id)) return state; // Idempotenz
  const s: WorkoutState = { ...state, appliedEventIds: new Set(state.appliedEventIds).add(e.id), exercises: state.exercises.map((x) => ({ ...x })) };
  if (s.status !== 'active' && s.status !== 'paused' && e.type !== 'SET_CORRECTED' && e.type !== 'SET_DELETED' && e.type !== 'RIR_ADDED') return state;

  switch (e.type) {
    case 'SET_LOGGED': {
      if (s.sets.some((x) => x.id === e.set.id)) return state;
      // Satz immer über die Progressionsspur verankern: Wurde der Plan inzwischen umgebaut,
      // auf die neue Position umschreiben; existiert die Übung nicht mehr, abweisen.
      if (e.set.type === 'work' && s.exercises[e.set.exerciseIndex]?.plan.trackKey !== e.set.trackKey) {
        const ni = s.exercises.findIndex((x) => x.plan.trackKey === e.set.trackKey && x.status !== 'done' && x.status !== 'skipped' && x.status !== 'stopped');
        if (ni < 0) return state;
        const setNumber = s.sets.filter((x) => x.type === 'work' && x.exerciseIndex === ni).length + 1;
        return reduce(state, { ...e, set: { ...e.set, exerciseIndex: ni, setNumber }, next: e.next ? { ...e.next, exerciseIndex: ni } : null });
      }
      // Doppeltipp-Schutz: derselbe Arbeitssatz-Platz darf nur einmal belegt werden
      if (e.set.type === 'work' && s.sets.some((x) => x.type === 'work' && x.exerciseIndex === e.set.exerciseIndex && x.setNumber === e.set.setNumber)) return state;
      // Dropsatz: nur einmal pro Hauptsatz innerhalb von 3 s (Doppeltipp)
      if (e.set.type === 'drop' && s.sets.some((x) => x.type === 'drop' && x.parentSetId === e.set.parentSetId && Math.abs(x.timestamp - e.set.timestamp) < 3000)) return state;
      s.sets = [...s.sets, e.set];
      if (e.set.flags.includes('pain')) s.painToday = true;
      if (e.decision) {
        s.decisions = [...s.decisions, e.decision];
        s.lastMessage = e.decision.message;
        s.lastReasonCodes = e.decision.reasonCodes;
      }
      s.awaitRirFor = null;
      if (e.next) {
        const ex = s.exercises[e.next.exerciseIndex];
        if (ex) {
          ex.load = e.next.load;
          ex.targets = e.next.targets;
          ex.intraIncreases = e.next.intraIncreases;
          ex.restExtended = e.next.restExtended;
          if (e.next.exerciseDone) ex.status = 'done';
          if (e.next.askRir) s.awaitRirFor = e.set.id;
        }
        if (e.next.exerciseDone) {
          const nxt = firstOpen(s.exercises, e.next.exerciseIndex + 1);
          s.current = nxt;
          if (nxt >= 0) s.exercises[nxt]!.status = 'active';
        }
      }
      return s;
    }
    case 'SET_CORRECTED': {
      const target = s.sets.find((x) => x.id === e.setId);
      if (!target) return state;
      s.sets = s.sets.map((x) => (x.id === e.setId ? { ...x, ...e.patch, quality: 'measured' } : x));
      if (e.patch.flags?.includes('pain')) s.painToday = true;
      if (target.type === 'emom' && s.emom && e.patch.reps != null) {
        s.emom = { ...s.emom, results: s.emom.results.map((r) => (r.interval === target.emomRound ? { ...r, reps: e.patch.reps! } : r)) };
      }
      return s;
    }
    case 'SET_DELETED': {
      const del = s.sets.find((x) => x.id === e.setId);
      if (!del) return state;
      s.sets = s.sets.filter((x) => x.id !== e.setId && x.parentSetId !== e.setId);
      if (del.type === 'emom' && s.emom) {
        s.emom = { ...s.emom, results: s.emom.results.filter((r) => r.interval !== del.emomRound), finished: false };
      }
      if (del && del.type === 'work') {
        const ex = s.exercises[del.exerciseIndex];
        if (ex && ex.status === 'done') {
          ex.status = 'active';
          if (s.current !== del.exerciseIndex && s.current >= 0 && s.exercises[s.current]) s.exercises[s.current]!.status = s.exercises[s.current]!.status === 'active' ? 'pending' : s.exercises[s.current]!.status;
          s.current = del.exerciseIndex;
        }
      }
      if (s.awaitRirFor === e.setId) s.awaitRirFor = null;
      return s;
    }
    case 'RIR_ADDED':
      s.sets = s.sets.map((x) => (x.id === e.setId ? { ...x, rir: e.rir } : x));
      if (s.awaitRirFor === e.setId) s.awaitRirFor = null;
      return s;
    case 'LOAD_CHANGED': {
      const ex = s.exercises[e.exerciseIndex];
      if (!ex) return state;
      ex.load = e.delta != null ? Math.max(0, Math.round(((ex.load ?? 0) + e.delta) * 100) / 100) : e.load;
      return s;
    }
    case 'EXERCISE_STATE_SET': {
      const ex = s.exercises[e.exerciseIndex];
      if (!ex) return state;
      // Nur anwenden, wenn die Berechnung auf dem aktuellen Stand der Sätze beruht (sonst veraltet)
      if (e.basis !== exerciseBasis(s, e.exerciseIndex)) return state;
      ex.load = e.load;
      ex.targets = e.targets;
      ex.intraIncreases = e.intraIncreases;
      ex.restExtended = e.restExtended;
      return s;
    }
    case 'EXERCISE_SKIPPED':
    case 'EXERCISE_STOPPED': {
      const ex = s.exercises[e.exerciseIndex];
      if (!ex) return state;
      ex.status = e.type === 'EXERCISE_SKIPPED' ? 'skipped' : 'stopped';
      if (s.current === e.exerciseIndex) {
        const nxt = firstOpen(s.exercises, e.exerciseIndex + 1);
        s.current = nxt;
        if (nxt >= 0) s.exercises[nxt]!.status = 'active';
      }
      s.rest = null;
      return s;
    }
    case 'EXERCISE_SELECTED': {
      const ex = s.exercises[e.exerciseIndex];
      if (!ex || ex.status === 'done' || ex.status === 'skipped' || ex.status === 'stopped') return state;
      if (s.current >= 0 && s.exercises[s.current]?.status === 'active') s.exercises[s.current]!.status = 'pending';
      ex.status = 'active';
      s.current = e.exerciseIndex;
      return s;
    }
    case 'EXERCISE_REPLACED': {
      const ex = s.exercises[e.exerciseIndex];
      if (!ex) return state;
      // Bereits erfasste Sätze bleiben bei der alten Übung: diese wird abgeschlossen, der Ersatz neu angehängt
      if (s.sets.some((x) => x.type === 'work' && x.exerciseIndex === e.exerciseIndex)) {
        ex.status = 'stopped';
        s.exercises = [...s.exercises, { plan: e.exercise, load: e.exercise.load, targets: [...e.exercise.targets], intraIncreases: 0, restExtended: false, status: 'active' }];
        s.plan = { ...s.plan, exercises: [...s.plan.exercises, e.exercise] };
        if (s.current >= 0 && s.current !== e.exerciseIndex && s.exercises[s.current]?.status === 'active') s.exercises[s.current]!.status = 'pending';
        s.current = s.exercises.length - 1;
        s.rest = null;
        return s;
      }
      s.exercises[e.exerciseIndex] = { plan: e.exercise, load: e.exercise.load, targets: [...e.exercise.targets], intraIncreases: 0, restExtended: false, status: ex.status === 'pending' ? 'pending' : 'active' };
      s.plan = { ...s.plan, exercises: s.plan.exercises.map((p, i) => (i === e.exerciseIndex ? e.exercise : p)) };
      return s;
    }
    case 'REST_STARTED':
      s.rest = { startedAt: e.at, endsAt: e.at + e.seconds * 1000, seconds: e.seconds };
      return s;
    case 'REST_ADJUSTED':
      if (s.rest) s.rest = { ...s.rest, endsAt: s.rest.startedAt + e.seconds * 1000, seconds: e.seconds };
      return s;
    case 'REST_ENDED':
      s.rest = null;
      return s;
    case 'PLAN_REPLANNED': {
      // erledigte Übungen behalten, Rest aus neuem Plan übernehmen
      // Übungen mit erfassten Sätzen, die im neuen Plan fehlen, bleiben als gestoppt (gekürzt) erhalten
      const newKeys = new Set(e.plan.exercises.map((p) => p.trackKey));
      const hasSets = (i: number) => s.sets.some((x) => x.type === 'work' && x.exerciseIndex === i);
      const done = s.exercises
        .map((x, i) => (x.status === 'done' || x.status === 'skipped' || x.status === 'stopped' ? x : hasSets(i) && !newKeys.has(x.plan.trackKey) ? { ...x, status: 'stopped' as const } : null))
        .filter((x): x is ExerciseState => x != null);
      const doneKeys = new Set(done.map((d) => d.plan.trackKey));
      const remaining = e.plan.exercises.filter((p) => !doneKeys.has(p.trackKey));
      const existing = new Map(s.exercises.map((x) => [x.plan.trackKey, x]));
      const rebuilt: ExerciseState[] = [
        ...done,
        ...remaining.map((p) => {
          const old = existing.get(p.trackKey);
          return { plan: p, load: old?.load ?? p.load, targets: p.targets.map((t, i) => old?.targets[i] ?? t), intraIncreases: old?.intraIncreases ?? 0, restExtended: old?.restExtended ?? false, status: 'pending' as const };
        }),
      ];
      // Satz-Indizes der bereits erfassten Sätze an neue Positionen anpassen
      // Sätze über die Progressionsspur zuordnen (nie über die alte Position)
      s.sets = s.sets.map((x) => {
        if (x.type === 'emom') return x;
        const ni = rebuilt.findIndex((r) => r.plan.trackKey === x.trackKey);
        return ni >= 0 ? { ...x, exerciseIndex: ni } : x;
      });
      s.exercises = rebuilt;
      s.plan = { ...e.plan, exercises: rebuilt.map((r) => r.plan) };
      s.current = firstOpen(s.exercises, 0);
      if (s.current >= 0) s.exercises[s.current]!.status = 'active';
      s.lastMessage = e.message;
      s.lastReasonCodes = e.reasonCodes;
      return s;
    }
    case 'EMOM_STARTED':
      if (s.emom && s.emom.startedAt == null) s.emom = { ...s.emom, startedAt: e.at };
      return s;
    case 'EMOM_ROUND_LOGGED':
      if (!s.emom || s.sets.some((x) => x.id === e.set.id) || s.emom.results.some((r) => r.interval === e.result.interval)) return state;
      s.emom = { ...s.emom, results: [...s.emom.results, e.result], slotTargets: e.slotTargets, finished: s.emom.finished || e.stop };
      s.sets = [...s.sets, e.set];
      s.lastMessage = e.message;
      if (e.set.flags.includes('pain')) s.painToday = true;
      return s;
    case 'EMOM_FINISHED':
      if (s.emom) s.emom = { ...s.emom, finished: true };
      return s;
    case 'PAUSED':
      if (s.status !== 'active') return state;
      s.status = 'paused';
      s.pausedAt = e.at;
      return s;
    case 'RESUMED': {
      if (s.status !== 'paused' || s.pausedAt == null) return state;
      const delta = e.at - s.pausedAt;
      s.pausedMs += delta;
      s.status = 'active';
      s.pausedAt = null;
      // Pausentimer läuft während einer Trainingsunterbrechung nicht weiter
      if (s.rest) s.rest = { ...s.rest, endsAt: s.rest.endsAt + delta, startedAt: s.rest.startedAt + delta };
      return s;
    }
    case 'SESSION_FINISHED':
      s.status = e.status;
      s.endedAt = e.at;
      s.coreCompleted = e.coreCompleted;
      s.rest = null;
      return s;
  }
}

export function replay(events: WorkoutEvent[]): WorkoutState | null {
  const sorted = [...events].sort((a, b) => a.at - b.at || (a.type === 'SESSION_STARTED' ? -1 : b.type === 'SESSION_STARTED' ? 1 : 0));
  let st: WorkoutState | null = null;
  for (const e of sorted) st = reduce(st, e);
  return st;
}

/** Fingerabdruck der Arbeitssätze einer Übung (für Veraltungs-Prüfung) */
export function exerciseBasis(s: WorkoutState, exerciseIndex: number): string {
  return workSetsOf(s, exerciseIndex)
    .map((x) => `${x.id}:${x.reps ?? x.seconds}:${x.load}:${x.rir}:${x.flags.join('+')}`)
    .join('|');
}

/** Arbeitssätze einer Übung in dieser Einheit */
export function workSetsOf(s: WorkoutState, exerciseIndex: number): SetRecord[] {
  return s.sets.filter((x) => x.exerciseIndex === exerciseIndex && x.type === 'work').sort((a, b) => a.timestamp - b.timestamp);
}

/** Verbleibende Pausenzeit (ms), robust gegen App-Wechsel: aus Zeitstempeln berechnet. */
export function restRemainingMs(s: WorkoutState, now: number): number | null {
  if (!s.rest) return null;
  if (s.status === 'paused' && s.pausedAt != null) return Math.max(0, s.rest.endsAt - s.pausedAt);
  return s.rest.endsAt - now;
}

export function elapsedMs(s: WorkoutState, now: number): number {
  const end = s.endedAt ?? (s.pausedAt ?? now);
  return Math.max(0, end - s.startedAt - s.pausedMs);
}

export function toSessionRecord(s: WorkoutState): SessionRecord {
  return {
    id: s.sessionId,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    templateId: s.plan.templateId,
    mode: s.plan.mode,
    equipmentProfileId: s.equipmentProfileId,
    plannedMinutes: s.plan.minutesAvailable,
    dayGoal: s.plan.dayGoal,
    status: s.status,
    readiness: s.readiness,
    coreCompleted: s.coreCompleted,
    planned: s.plan.exercises.map((p) => ({ exerciseId: p.exerciseId, trackKey: p.trackKey, role: p.role, sets: p.sets, targets: p.targets, load: p.load })),
  };
}
