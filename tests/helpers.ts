import type { AthleteProfile, EquipmentProfile, SessionRecord, SetRecord, PlannedExerciseSnapshot, SetFlag, SessionMode } from '../src/engine/types';
import { getExercise, trackKeyOf, TEMPLATE_BY_ID } from '../src/engine/library';
import { emptyHistory, type History } from '../src/engine/history';
import { coreCompleted } from '../src/engine/cycle';

export const DAY = 86_400_000;
/** 28.11.2026 07:00 Lokalzeit (als UTC-Näherung) */
export const T0 = Date.UTC(2026, 10, 28, 6, 0, 0);

export const HOME_GYM: EquipmentProfile = {
  id: 'home',
  name: 'Home Gym',
  items: ['barbell', 'plates', 'bench', 'rack', 'dip_station', 'pullup_bar', 'dip_belt', 'dumbbells', 'kettlebell', 'bands', 'jump_rope', 'pushup_handles', 'low_bar', 'cable'],
  barbellKg: 20,
  plates: [
    { kg: 1.25, count: 2 },
    { kg: 2.5, count: 4 },
    { kg: 5, count: 4 },
    { kg: 10, count: 4 },
    { kg: 20, count: 4 },
  ],
  dumbbellsKg: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30],
  kettlebellsKg: [16, 24],
  confirmed: true,
};

export const VACATION: EquipmentProfile = {
  id: 'vac',
  name: 'Urlaub',
  items: ['pullup_bar', 'jump_rope', 'bands', 'pushup_handles'],
  barbellKg: null,
  plates: [],
  dumbbellsKg: [],
  kettlebellsKg: [],
  confirmed: true,
};

export const PROFILE: AthleteProfile = {
  id: 'me',
  bodyweightKg: 82,
  goals: { strength: 40, hypertrophy: 40, athletic: 20 },
  goalsConfirmed: true,
  experience: 'advanced',
  preferredExerciseIds: ['australian_pullup'],
  protectedExerciseIds: ['australian_pullup', 'australian_pullup_fe'],
  excludedExerciseIds: [],
  limitations: [],
  preferredTrainingTime: '06:30',
  defaultMinutes: 45,
  activeEquipmentProfileId: 'home',
  structure: 'ppl',
};

let seq = 0;
export const uid = (p = 'id'): string => `${p}-${++seq}`;

export interface SetSpec {
  ex: string;
  range: [number, number];
  load: number | null;
  reps: number[];
  rir?: (number | null)[];
  type?: SetRecord['type'];
  flags?: SetFlag[][];
  rest?: number;
}

export function makeSet(sessionId: string, spec: SetSpec, i: number, ts: number, exerciseIndex: number, parentSetId: string | null = null): SetRecord {
  const ex = getExercise(spec.ex);
  return {
    id: uid('set'),
    sessionId,
    exerciseId: spec.ex,
    trackKey: trackKeyOf(spec.ex, spec.range[0], spec.range[1]),
    exerciseIndex,
    setNumber: i + 1,
    type: spec.type ?? 'work',
    loadType: ex.loadType,
    targetLoad: spec.load,
    load: spec.load,
    bodyweightKg: 82,
    targetReps: null,
    reps: ex.measure === 'seconds' ? null : spec.reps[i]!,
    seconds: ex.measure === 'seconds' ? spec.reps[i]! : null,
    rir: spec.rir?.[i] ?? null,
    restBeforeSec: i === 0 ? null : (spec.rest ?? null),
    parentSetId,
    emomRound: null,
    emomWorkSec: null,
    timestamp: ts + i * 180_000,
    source: 'manual',
    quality: 'measured',
    flags: spec.flags?.[i] ?? [],
  };
}

/** Fügt eine Einheit mit Sätzen hinzu. */
export function addSession(h: History, opts: { at: number; templateId: string | null; specs: SetSpec[]; status?: SessionRecord['status']; mode?: SessionMode; plannedOverride?: PlannedExerciseSnapshot[] }): SessionRecord {
  const id = uid('session');
  const tpl = opts.templateId ? TEMPLATE_BY_ID.get(opts.templateId) : undefined;
  const planned: PlannedExerciseSnapshot[] =
    opts.plannedOverride ??
    (tpl
      ? tpl.exercises.map((p) => ({ exerciseId: p.exerciseId, trackKey: trackKeyOf(p.exerciseId, p.repMin, p.repMax), role: p.role, sets: p.sets, targets: Array(p.sets).fill(p.repMin), load: p.load ?? null }))
      : opts.specs.map((s) => ({ exerciseId: s.ex, trackKey: trackKeyOf(s.ex, s.range[0], s.range[1]), role: 'primary' as const, sets: s.reps.length, targets: s.reps, load: s.load })));
  const sets: SetRecord[] = [];
  opts.specs.forEach((spec, ei) => {
    spec.reps.forEach((_, i) => sets.push(makeSet(id, spec, i, opts.at + ei * 900_000, ei)));
  });
  const session: SessionRecord = {
    id,
    startedAt: opts.at,
    endedAt: opts.at + 45 * 60_000,
    templateId: opts.templateId,
    mode: opts.mode ?? 'regular',
    equipmentProfileId: 'home',
    plannedMinutes: 45,
    dayGoal: '',
    status: opts.status ?? 'completed',
    readiness: null,
    coreCompleted: false,
    planned,
  };
  session.coreCompleted = coreCompleted(session, sets);
  h.sessions.push(session);
  h.sets.push(...sets);
  return session;
}

export function historyWithVerifiedLog(): History {
  const h = emptyHistory();
  h.bodyweightKg = 82;
  const s = addSession(h, {
    at: T0,
    templateId: 'push_a',
    status: 'partial',
    specs: [
      { ex: 'bench_press', range: [3, 5], load: 75, reps: [3, 4, 3, 4] },
      { ex: 'dips', range: [8, 10], load: 20, reps: [8, 8, 8, 6] },
    ],
  });
  // Dropsatz mit Körpergewicht × 8, verknüpft mit dem letzten Dips-Satz
  const lastDip = h.sets.filter((x) => x.sessionId === s.id && x.exerciseId === 'dips').pop()!;
  h.sets.push({ ...lastDip, id: uid('set'), type: 'drop', load: 0, reps: 8, parentSetId: lastDip.id, setNumber: 5, timestamp: lastDip.timestamp + 20_000 });
  return h;
}
