/**
 * Ebene C – Welche Einheit ist als Nächstes dran?
 *
 * Zyklus ist fortlaufend und nicht an Wochentage gebunden.
 *  C1 Zeiger rückt nur vor, wenn eine Einheit ihre Kernbelastung erreicht hat
 *     (Hauptübung mit mindestens minSets Arbeitssätzen).                    CYCLE_NEXT_IN_ORDER
 *  C2 Letzte Einheit dieses Templates ohne Kernbelastung → wiederholen.     CYCLE_REPEAT_INCOMPLETE
 *  C3 Primärmuskeln der fälligen Einheit in den letzten 36 h mit ≥ 6 harten Sätzen belastet
 *     → nächste nicht kollidierende Einheit vorziehen; die übersprungene bleibt fällig. CYCLE_SKIP_FATIGUED
 *  C4 Ausgefallene Tage verändern den Zyklus nicht. Pause ≥ 14 Tage → Wiedereinstieg. CYCLE_GAP_REENTRY
 */
import type { Muscle, ReasonCode, SessionRecord, SetRecord, WorkoutTemplate } from './types';
import { CYCLES, TEMPLATE_BY_ID, getExercise } from './library';
import { hardSetsByMuscle, type History } from './history';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const FATIGUE_WINDOW_H = 36;
export const FATIGUE_HARD_SETS = 6;
export const GAP_REENTRY_DAYS = 14;
export const GAP_LONG_DAYS = 28;

export interface CycleChoice {
  templateId: string;
  reasonCodes: ReasonCode[];
  message: string;
  /** Tage seit der letzten abgeschlossenen Einheit (null = keine) */
  daysSinceLast: number | null;
  queue: string[];
}

/** Hat eine Einheit die Kernbelastung erreicht? Hauptübung(en) mit ≥ minSets Arbeitssätzen. */
export function coreCompleted(session: Pick<SessionRecord, 'templateId' | 'planned'>, sets: SetRecord[], minSetsByTrack?: Map<string, number>): boolean {
  const primaries = session.planned.filter((p) => p.role === 'primary');
  if (primaries.length === 0) return sets.some((s) => s.type === 'work' || s.type === 'emom');
  const tpl = session.templateId ? TEMPLATE_BY_ID.get(session.templateId) : undefined;
  return primaries.every((p) => {
    const required = minSetsByTrack?.get(p.trackKey) ?? tpl?.exercises.find((e) => e.exerciseId === p.exerciseId && e.role === 'primary')?.minSets ?? Math.max(1, p.sets - 1);
    const done = sets.filter((s) => s.trackKey === p.trackKey && s.type === 'work').length;
    return done >= required;
  });
}

/** Fälligkeitsreihenfolge aus der chronologischen Historie ableiten. */
export function cycleQueue(h: History, cycle: string[]): string[] {
  const done = h.sessions
    .filter((s) => (s.status === 'completed' || s.status === 'partial') && s.coreCompleted && s.templateId && cycle.includes(s.templateId))
    .sort((a, b) => a.startedAt - b.startedAt);
  let p = 0;
  const ahead = new Map<string, number>();
  const advance = () => {
    for (let guard = 0; guard < cycle.length * 2; guard++) {
      const t = cycle[p % cycle.length]!;
      const n = ahead.get(t) ?? 0;
      if (n > 0) {
        ahead.set(t, n - 1);
        p++;
      } else break;
    }
  };
  for (const s of done) {
    advance();
    const due = cycle[p % cycle.length]!;
    if (s.templateId === due) p++;
    else ahead.set(s.templateId!, (ahead.get(s.templateId!) ?? 0) + 1);
  }
  advance();
  const start = p % cycle.length;
  const queue: string[] = [];
  for (let i = 0; i < cycle.length; i++) queue.push(cycle[(start + i) % cycle.length]!);
  // vorgezogene Einheiten ans Ende
  return [...queue.filter((t) => !(ahead.get(t) ?? 0)), ...queue.filter((t) => (ahead.get(t) ?? 0) > 0)];
}

function primaryMuscles(t: WorkoutTemplate): Muscle[] {
  const out = new Set<Muscle>();
  for (const e of t.exercises) if (e.role === 'primary') for (const m of getExercise(e.exerciseId).primary) out.add(m);
  return [...out];
}

export function chooseTemplate(h: History, structure: keyof typeof CYCLES, now: number): CycleChoice {
  const cycle = CYCLES[structure];
  const finished = h.sessions.filter((s) => s.status === 'completed' || s.status === 'partial').sort((a, b) => b.startedAt - a.startedAt);
  const lastAny = finished[0];
  const daysSinceLast = lastAny ? Math.floor((now - (lastAny.endedAt ?? lastAny.startedAt)) / DAY) : null;
  const codes: ReasonCode[] = [];
  const msgs: string[] = [];

  // C2 – letzte Einheit im Zyklus unvollständig → wiederholen
  const lastInCycle = finished.find((s) => s.templateId && cycle.includes(s.templateId));
  let queue = cycleQueue(h, cycle);
  if (lastInCycle && !lastInCycle.coreCompleted) {
    queue = [lastInCycle.templateId!, ...queue.filter((t) => t !== lastInCycle.templateId)];
    codes.push('CYCLE_REPEAT_INCOMPLETE');
    msgs.push(`${TEMPLATE_BY_ID.get(lastInCycle.templateId!)!.name} wurde nicht abgeschlossen und ist erneut dran.`);
  }

  // C3 – Ermüdung der Primärmuskeln
  const load = hardSetsByMuscle(h, now - FATIGUE_WINDOW_H * HOUR, now);
  let chosen = queue[0]!;
  for (const t of queue) {
    const tpl = TEMPLATE_BY_ID.get(t)!;
    const tired = primaryMuscles(tpl).filter((m) => (load.get(m) ?? 0) >= FATIGUE_HARD_SETS);
    if (tired.length === 0) {
      chosen = t;
      break;
    }
    if (t === queue[0]) {
      codes.push('CYCLE_SKIP_FATIGUED');
      msgs.push(`${tpl.name} verschoben: ${tired.map(muscleName).join(', ')} in den letzten ${FATIGUE_WINDOW_H} h bereits stark belastet.`);
    }
  }
  if (!codes.includes('CYCLE_REPEAT_INCOMPLETE') && !codes.includes('CYCLE_SKIP_FATIGUED')) codes.push('CYCLE_NEXT_IN_ORDER');
  if (daysSinceLast != null && daysSinceLast >= GAP_REENTRY_DAYS) {
    codes.push('CYCLE_GAP_REENTRY');
    msgs.push(`${daysSinceLast} Tage Pause: Wiedereinstieg mit reduzierter Last.`);
  }
  return { templateId: chosen, reasonCodes: codes, message: msgs.join(' ') || `Als Nächstes im Zyklus: ${TEMPLATE_BY_ID.get(chosen)!.name}.`, daysSinceLast, queue };
}

const MUSCLE_DE: Record<Muscle, string> = {
  chest: 'Brust',
  front_delts: 'vordere Schulter',
  side_delts: 'seitliche Schulter',
  rear_delts: 'hintere Schulter',
  triceps: 'Trizeps',
  lats: 'Latissimus',
  upper_back: 'oberer Rücken',
  biceps: 'Bizeps',
  forearms: 'Unterarme',
  quads: 'Quadrizeps',
  glutes: 'Gesäss',
  hamstrings: 'Beinbeuger',
  calves: 'Waden',
  core: 'Rumpf',
  conditioning: 'Kondition',
};
export const muscleName = (m: Muscle): string => MUSCLE_DE[m];
