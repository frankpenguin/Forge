/**
 * Abfragen über die Trainingshistorie. Die Historie (Sätze + Einheiten) ist die einzige
 * Wahrheitsquelle: Progressionsziele werden immer daraus abgeleitet, nie separat gespeichert.
 * Dadurch wirken nachträgliche Korrekturen automatisch auf alle Empfehlungen.
 */
import type { Baseline, SessionRecord, SetRecord, TrackOverride, Muscle } from './types';
import { getExercise } from './library';

export interface History {
  sessions: SessionRecord[];
  sets: SetRecord[];
  baselines: Baseline[];
  overrides: TrackOverride[];
  bodyweightKg: number | null;
}

export const emptyHistory = (): History => ({ sessions: [], sets: [], baselines: [], overrides: [], bodyweightKg: null });

export interface Exposure {
  sessionId: string;
  date: number;
  trackKey: string;
  exerciseId: string;
  /** Hauptarbeitslast der Einheit (häufigste Last; bei Gleichstand die höhere) */
  workLoad: number | null;
  /** Arbeitssätze mit der Hauptarbeitslast, chronologisch */
  sets: SetRecord[];
  /** alle Arbeitssätze der Spur in dieser Einheit */
  allWorkSets: SetRecord[];
  plannedSets: number | null;
  plannedTargets: number[] | null;
  hadPain: boolean;
  source: 'history' | 'baseline';
}

/** Modi, deren Leistungen nicht für Progressionsvergleiche taugen. */
const NON_COMPARABLE_MODES = new Set(['deload', 'recovery']);

function modeOf(h: History, sessionId: string): SessionRecord | undefined {
  return h.sessions.find((s) => s.id === sessionId);
}

function dominantLoad(sets: SetRecord[]): number | null {
  const counts = new Map<number, number>();
  for (const s of sets) if (s.load != null) counts.set(s.load, (counts.get(s.load) ?? 0) + 1);
  let best: number | null = null;
  let bestN = 0;
  for (const [load, n] of counts) {
    if (n > bestN || (n === bestN && best != null && load > best)) {
      best = load;
      bestN = n;
    }
  }
  return best;
}

/**
 * Vergleichbare Ausführungen einer Progressionsspur, neueste zuerst.
 * Ausgeschlossen: Aufwärm-, Drop- und EMOM-Sätze sowie Deload-/Recovery-Einheiten.
 * Wenn keine Historie existiert, wird eine bestätigte Ausgangsbasis als Ausführung geliefert.
 */
export function exposures(h: History, trackKey: string, opts: { includeNonComparable?: boolean } = {}): Exposure[] {
  const bySession = new Map<string, SetRecord[]>();
  for (const s of h.sets) {
    if (s.trackKey !== trackKey || s.type !== 'work') continue;
    const arr = bySession.get(s.sessionId);
    if (arr) arr.push(s);
    else bySession.set(s.sessionId, [s]);
  }
  const out: Exposure[] = [];
  for (const [sessionId, sets] of bySession) {
    const session = modeOf(h, sessionId);
    if (!opts.includeNonComparable && session && NON_COMPARABLE_MODES.has(session.mode)) continue;
    sets.sort((a, b) => a.timestamp - b.timestamp || a.setNumber - b.setNumber);
    const workLoad = dominantLoad(sets);
    const planned = session?.planned.find((p) => p.trackKey === trackKey);
    out.push({
      sessionId,
      date: session?.startedAt ?? sets[0]!.timestamp,
      trackKey,
      exerciseId: sets[0]!.exerciseId,
      workLoad,
      sets: sets.filter((s) => s.load === workLoad),
      allWorkSets: sets,
      plannedSets: planned?.sets ?? null,
      plannedTargets: planned?.targets ?? null,
      hadPain: sets.some((s) => s.flags.includes('pain')),
      source: 'history',
    });
  }
  out.sort((a, b) => b.date - a.date);
  if (out.length === 0) {
    const b = h.baselines.filter((x) => x.trackKey === trackKey).sort((x, y) => y.date - x.date)[0];
    if (b) out.push(baselineExposure(b));
  }
  return out;
}

function baselineExposure(b: Baseline): Exposure {
  const sets: SetRecord[] = b.reps.map((reps, i) => ({
    id: `baseline-${b.trackKey}-${i}`,
    sessionId: 'baseline',
    exerciseId: b.exerciseId,
    trackKey: b.trackKey,
    exerciseIndex: 0,
    setNumber: i + 1,
    type: 'work',
    loadType: getExercise(b.exerciseId).loadType,
    targetLoad: b.load,
    load: b.load,
    bodyweightKg: null,
    targetReps: null,
    reps,
    seconds: null,
    rir: null,
    restBeforeSec: null,
    parentSetId: null,
    emomRound: null,
    emomWorkSec: null,
    timestamp: b.date,
    source: 'import',
    quality: b.source === 'log_verified' ? 'imported_verified' : 'imported_unverified',
    flags: [],
  }));
  return {
    sessionId: 'baseline',
    date: b.date,
    trackKey: b.trackKey,
    exerciseId: b.exerciseId,
    workLoad: b.load,
    sets,
    allWorkSets: sets,
    plannedSets: b.reps.length,
    plannedTargets: null,
    hadPain: false,
    source: 'baseline',
  };
}

/** Aktive manuelle Ziellast (neuer als die letzte Ausführung). */
export function activeOverride(h: History, trackKey: string, lastExposureDate: number | null): TrackOverride | null {
  const o = h.overrides.filter((x) => x.trackKey === trackKey).sort((a, b) => b.at - a.at)[0];
  if (!o) return null;
  if (lastExposureDate != null && o.at < lastExposureDate) return null;
  return o;
}

/** Wert eines Satzes in der Zählgrösse der Übung (Wiederholungen oder Sekunden). */
export const amount = (s: SetRecord): number => s.reps ?? s.seconds ?? 0;

/** Abgeschlossene Einheiten (inkl. Teiltrainings), neueste zuerst. */
export function finishedSessions(h: History): SessionRecord[] {
  return h.sessions
    .filter((s) => s.status === 'completed' || s.status === 'partial')
    .sort((a, b) => b.startedAt - a.startedAt);
}

/**
 * Harte Sätze pro Muskelgruppe in einem Zeitfenster.
 * Primärmuskel = 1, Sekundärmuskel = 0,5. EMOM-Runden zählen 0,4 (Annahme, siehe PRD §8.6),
 * Aufwärmsätze 0, Dropsätze 0,5.
 */
export function hardSetsByMuscle(h: History, fromMs: number, toMs: number): Map<Muscle, number> {
  const m = new Map<Muscle, number>();
  for (const s of h.sets) {
    if (s.timestamp < fromMs || s.timestamp > toMs) continue;
    const w = s.type === 'work' || s.type === 'backoff' ? 1 : s.type === 'drop' ? 0.5 : s.type === 'emom' ? 0.4 : 0;
    if (w === 0) continue;
    const ex = getExercise(s.exerciseId);
    for (const mu of ex.primary) m.set(mu, (m.get(mu) ?? 0) + w);
    for (const mu of ex.secondary) m.set(mu, (m.get(mu) ?? 0) + w * 0.5);
  }
  return m;
}
