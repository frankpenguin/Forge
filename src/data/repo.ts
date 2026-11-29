/**
 * Repository: einzige Stelle, die in die Datenbank schreibt.
 * Schreibvorgänge laufen seriell (eine Warteschlange) und transaktional:
 * Ereignis + abgeleitete Einheit + Sätze + Entscheidungen werden gemeinsam gespeichert oder gar nicht.
 * Ein Satz gilt als "bestätigt", sobald `dispatch` aufgelöst ist.
 */
import { db } from './db';
import type { AthleteProfile, Baseline, EquipmentProfile, SessionRecord, SetRecord, TrackOverride } from '../engine/types';
import { getExercise } from '../engine/library';
import { coreCompleted } from '../engine/cycle';
import { trackKeyForAddedSet } from '../engine/recap';
import type { History } from '../engine/history';
import type { EmomPlan, EmomRoundResult } from '../engine/emom';
import { reduce, toSessionRecord, type WorkoutEvent, type WorkoutState } from '../workout/machine';

let queue: Promise<unknown> = Promise.resolve();

/**
 * Ereignisse anwenden und persistieren. Gibt den neuen Zustand zurück (erst nach Commit).
 * Der Zustand wird innerhalb der Transaktion aus den gespeicherten Ereignissen rekonstruiert –
 * ein veralteter Zustand des Aufrufers kann dadurch nie gespeicherte Daten überschreiben.
 * Der Parameter `_state` dient nur der Lesbarkeit an der Aufrufstelle.
 */
export function dispatch(_state: WorkoutState | null, events: WorkoutEvent[]): Promise<WorkoutState | null> {
  return dispatchDetailed(_state, events).then((r) => r.state);
}

export interface DispatchResult {
  state: WorkoutState | null;
  /** Ereignisse ohne Wirkung (z. B. Satz nach Trainingsende, Doppeltipp) – nicht gespeichert */
  rejected: WorkoutEvent[];
}

export function dispatchDetailed(_state: WorkoutState | null, events: WorkoutEvent[]): Promise<DispatchResult> {
  const run = async (): Promise<DispatchResult> => {
    if (events.length === 0) return { state: _state, rejected: [] };
    const d = db();
    const sessionId = events[0]!.sessionId;
    return d.transaction('rw', [d.events, d.sessions, d.sets, d.decisions, d.emomRuns], async () => {
      const stored = await d.events.where('sessionId').equals(sessionId).toArray();
      stored.sort((a, b) => a.seq - b.seq);
      let st: WorkoutState | null = null;
      for (const r of stored) st = reduce(st, r.event);
      const before = st;
      let seq = stored.length ? stored[stored.length - 1]!.seq : 0;
      let changed = false;
      const rejected: WorkoutEvent[] = [];
      for (const e of events) {
        if (e.sessionId !== sessionId) throw new Error('Ereignisse verschiedener Einheiten in einem Aufruf');
        if (stored.some((r) => r.id === e.id) || (await d.events.get(e.id))) continue; // Duplikatschutz
        const next = reduce(st, e);
        if (next === st) {
          rejected.push(e); // Ereignis ohne Wirkung nicht speichern
          continue;
        }
        await d.events.add({ id: e.id, sessionId, at: e.at, seq: ++seq, event: e });
        st = next;
        changed = true;
      }
      if (st && changed) await materialize(st, before);
      return { state: st, rejected };
    });
  };
  return enqueue(run);
}

/** Alle Schreibvorgänge laufen nacheinander durch dieselbe Warteschlange. */
function enqueue<T>(run: () => Promise<T>): Promise<T> {
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

/**
 * Status einer beendeten Einheit an die tatsächlich gespeicherten Sätze anpassen (inkl. nachgetragener).
 * Basis ist der Stand laut Ereignisprotokoll; Nachträge heben ihn an (abgebrochen → Teiltraining,
 * Kernbelastung erreicht), aber nie unter diese Basis.
 */
function reconcileFinished(rec: SessionRecord, sets: SetRecord[]): SessionRecord {
  if (rec.status !== 'completed' && rec.status !== 'partial' && rec.status !== 'abandoned') return rec;
  const hasWork = sets.some((s) => s.type === 'work' || s.type === 'emom');
  const status = rec.status === 'abandoned' && hasWork ? 'partial' : rec.status;
  const core = rec.coreCompleted || (hasWork && coreCompleted(rec, sets));
  return status === rec.status && core === rec.coreCompleted ? rec : { ...rec, status, coreCompleted: core, endedAt: rec.endedAt ?? rec.startedAt };
}

/**
 * Status und Kernbelastung einer beendeten Einheit neu bestimmen, z. B. nach Nachtragen oder Löschen.
 * Basis: Zustand aus dem Ereignisprotokoll, falls dort beendet; sonst der gespeicherte Status, Kernbelastung aus den Sätzen.
 * Muss innerhalb einer Transaktion über events, sessions und sets laufen.
 */
async function refreshFinishedStatus(sessionId: string): Promise<void> {
  const d = db();
  const rec = await d.sessions.get(sessionId);
  if (!rec) return;
  const rows = await d.events.where('sessionId').equals(sessionId).toArray();
  rows.sort((a, b) => a.seq - b.seq);
  let st: WorkoutState | null = null;
  for (const r of rows) st = reduce(st, r.event);
  // Ohne Abschlussereignis (Import, oder nach Absturz automatisch abgeschlossen): gespeicherter Status, Kernbelastung aus den Sätzen.
  const finishedByEvent = st != null && (st.status === 'completed' || st.status === 'partial' || st.status === 'abandoned');
  const base: SessionRecord = finishedByEvent ? toSessionRecord(st!) : { ...rec, coreCompleted: false };
  const sets = await d.sets.where('sessionId').equals(sessionId).toArray();
  const next = reconcileFinished(base, sets);
  if (next.status !== rec.status || next.coreCompleted !== rec.coreCompleted) {
    await d.sessions.put({ ...rec, status: next.status, coreCompleted: next.coreCompleted, endedAt: rec.endedAt ?? next.endedAt });
  }
}

async function materialize(st: WorkoutState, before: WorkoutState | null): Promise<void> {
  const d = db();
  // Nur Sätze löschen, die ein Ereignis entfernt hat. Nachgetragene Sätze (ausserhalb des Ereignisprotokolls) bleiben.
  const keep = new Set(st.sets.map((s) => s.id));
  const remove = (before?.sets ?? []).map((s) => s.id).filter((k) => !keep.has(k));
  if (remove.length) await d.sets.bulkDelete(remove);
  if (st.sets.length) await d.sets.bulkPut(st.sets);
  const all = await d.sets.where('sessionId').equals(st.sessionId).toArray();
  await d.sessions.put(reconcileFinished(toSessionRecord(st), all));
  if (st.decisions.length) await d.decisions.bulkPut(st.decisions);
  if (st.emom && st.emom.results.length) {
    await d.emomRuns.put({ id: st.sessionId, key: st.emom.plan.key, at: st.startedAt, plan: st.emom.plan, results: st.emom.results });
  }
}

export async function loadSessionEvents(sessionId: string): Promise<WorkoutEvent[]> {
  const rows = await db().events.where('sessionId').equals(sessionId).toArray();
  return rows.sort((a, b) => a.seq - b.seq).map((r) => r.event);
}

/** Zustand einer Einheit aus den Ereignissen (in Speicherreihenfolge). */
export async function loadSessionState(sessionId: string): Promise<WorkoutState | null> {
  let st: WorkoutState | null = null;
  for (const e of await loadSessionEvents(sessionId)) st = reduce(st, e);
  return st;
}

/** Unterbrochene Einheit finden und aus den Ereignissen wiederherstellen. */
export async function recoverActiveSession(): Promise<WorkoutState | null> {
  const open = await db().sessions.where('status').anyOf('active', 'paused').toArray();
  if (open.length === 0) return null;
  open.sort((a, b) => b.startedAt - a.startedAt);
  const st = await loadSessionState(open[0]!.id);
  // Ältere offene Einheiten (z. B. nach mehrfachem Absturz) als Teiltraining abschliessen
  for (const o of open.slice(1)) await db().sessions.update(o.id, { status: 'partial', endedAt: o.endedAt ?? o.startedAt });
  return st;
}

export async function loadHistory(): Promise<History> {
  const d = db();
  const [sessions, sets, baselines, overrides, bw, profile] = await Promise.all([
    d.sessions.toArray(),
    d.sets.toArray(),
    d.baselines.toArray(),
    d.overrides.toArray(),
    d.bodyweight.orderBy('at').last(),
    d.profile.toCollection().first(),
  ]);
  return { sessions, sets, baselines, overrides, bodyweightKg: bw?.kg ?? profile?.bodyweightKg ?? null };
}

export async function loadEmomHistory(): Promise<Map<string, { plan: EmomPlan; results: EmomRoundResult[] }>> {
  const runs = await db().emomRuns.orderBy('at').toArray();
  const m = new Map<string, { plan: EmomPlan; results: EmomRoundResult[] }>();
  for (const r of runs) m.set(r.key, { plan: r.plan, results: r.results });
  return m;
}

export async function getProfile(): Promise<AthleteProfile | undefined> {
  return db().profile.toCollection().first();
}
export async function saveProfile(p: AthleteProfile): Promise<void> {
  await db().profile.put(p);
}
export async function getEquipment(): Promise<EquipmentProfile[]> {
  return db().equipment.toArray();
}
export async function saveEquipment(e: EquipmentProfile): Promise<void> {
  await db().equipment.put(e);
}
export async function saveBaselines(b: Baseline[]): Promise<void> {
  await db().baselines.bulkPut(b);
}
export async function addOverride(o: TrackOverride): Promise<void> {
  await db().overrides.put({ ...o, id: `${o.trackKey}-${o.at}` });
}
export async function addBodyweight(kg: number, at: number): Promise<void> {
  await db().bodyweight.put({ id: `bw-${at}`, at, kg });
}
export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db().meta.get(key))?.value as T | undefined;
}
export async function setMeta(key: string, value: unknown): Promise<void> {
  await db().meta.put({ key, value });
}

/** Einzelnen historischen Satz bearbeiten (Historie ist editierbar). */
export async function updateHistoricSet(id: string, patch: Partial<{ reps: number | null; seconds: number | null; load: number | null; rir: number | null }>): Promise<void> {
  await db().sets.update(id, { ...patch, quality: 'measured' });
}
export interface HistoricSetInput {
  sessionId: string;
  exerciseId: string;
  reps: number | null;
  seconds: number | null;
  load: number | null;
  rir: number | null;
}

/** Satz nachträglich zu einer abgeschlossenen Einheit hinzufügen (z. B. nach dem Training ergänzt). */
export async function addHistoricSet(input: HistoricSetInput & { id: string }): Promise<SetRecord> {
  const [set] = await addHistoricSets(input, [input.id]);
  return set!;
}

/**
 * Mehrere gleiche Sätze nachtragen, in einer Transaktion.
 * Idempotent: Bereits gespeicherte IDs werden übersprungen (Doppeltipp speichert nichts doppelt).
 * Körpergewicht: aus der Einheit selbst, sonst letzte Messung bis Trainingsende, sonst unbekannt (null).
 * Einheitsstatus und Kernbelastung werden danach an die Sätze angepasst.
 */
export function addHistoricSets(input: HistoricSetInput, ids: string[]): Promise<SetRecord[]> {
  return enqueue(() => {
    const d = db();
    return d.transaction('rw', [d.sets, d.sessions, d.bodyweight, d.events], async () => {
      const session = await d.sessions.get(input.sessionId);
      if (!session) throw new Error('Einheit nicht gefunden');
      const sessionSets = await d.sets.where('sessionId').equals(input.sessionId).toArray();
      const known = new Set(sessionSets.map((x) => x.id));
      const fresh = ids.filter((id, i) => !known.has(id) && ids.indexOf(id) === i);
      if (fresh.length === 0) return [];
      for (const id of fresh) if (await d.sets.get(id)) throw new Error('Satz-ID gehört zu einer anderen Einheit');
      const ex = getExercise(input.exerciseId);
      const trackKey = trackKeyForAddedSet(session, sessionSets, input.exerciseId);
      const same = sessionSets.filter((x) => x.exerciseId === input.exerciseId);
      const exerciseIndex = same[0]?.exerciseIndex ?? Math.max(-1, ...sessionSets.map((x) => x.exerciseIndex)) + 1;
      const lastTs = Math.max(session.startedAt, ...sessionSets.map((x) => x.timestamp));
      const sessionEnd = session.endedAt ?? lastTs;
      const bw =
        [...sessionSets].sort((a, b) => b.timestamp - a.timestamp).find((x) => x.bodyweightKg != null)?.bodyweightKg ??
        (await d.bodyweight.where('at').belowOrEqual(sessionEnd).last())?.kg ??
        null;
      const workDone = same.filter((x) => x.type === 'work').length;
      const added: SetRecord[] = fresh.map((id, i) => ({
        id, sessionId: input.sessionId, exerciseId: input.exerciseId, trackKey, exerciseIndex,
        setNumber: workDone + i + 1, type: 'work', loadType: ex.loadType,
        targetLoad: null, load: ex.loadType === 'bodyweight' ? 0 : input.load, bodyweightKg: bw, targetReps: null,
        reps: ex.measure === 'seconds' ? null : input.reps, seconds: ex.measure === 'seconds' ? (input.seconds ?? input.reps) : null,
        rir: input.rir, restBeforeSec: null, parentSetId: null, emomRound: null, emomWorkSec: null,
        timestamp: lastTs + 60_000 * (i + 1), source: 'manual', quality: 'measured', flags: [], note: 'nachgetragen',
      }));
      await d.sets.bulkAdd(added);
      await refreshFinishedStatus(input.sessionId);
      return added;
    });
  });
}

/** Historischen Satz löschen (mit Dropsätzen); Status und Kernbelastung der Einheit werden nachgeführt. */
export function deleteHistoricSet(id: string): Promise<void> {
  return enqueue(async () => {
    const d = db();
    await d.transaction('rw', [d.sets, d.sessions, d.events], async () => {
      const set = await d.sets.get(id);
      const children = await d.sets.filter((s) => s.parentSetId === id).primaryKeys();
      await d.sets.bulkDelete([id, ...children]);
      if (set) await refreshFinishedStatus(set.sessionId);
    });
  });
}
export async function deleteSession(id: string): Promise<void> {
  const d = db();
  await d.transaction('rw', [d.sessions, d.sets, d.events, d.decisions, d.emomRuns], async () => {
    await d.sets.where('sessionId').equals(id).delete();
    await d.events.where('sessionId').equals(id).delete();
    await d.decisions.where('sessionId').equals(id).delete();
    await d.emomRuns.delete(id);
    await d.sessions.delete(id);
  });
}
/** Nutzerkontrollierte Löschung aller Daten. */
export async function wipeAll(): Promise<void> {
  const d = db();
  await d.transaction('rw', d.tables, async () => {
    for (const t of d.tables) await t.clear();
  });
}
