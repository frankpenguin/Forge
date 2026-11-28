import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ForgeDB, setDb } from '../src/data/db';
import { dispatch, dispatchDetailed, loadHistory, loadEmomHistory, saveProfile, saveEquipment } from '../src/data/repo';
import * as A from '../src/workout/actions';
import { parse, type VoiceContext } from '../src/voice/parser';
import { workSetsOf, type WorkoutEvent, type WorkoutState } from '../src/workout/machine';
import { planSession } from '../src/engine/planner';
import { HOME_GYM, VACATION, PROFILE, T0, DAY, historyWithVerifiedLog } from './helpers';

let n = 0;
const uid = () => `r${++n}`;
let clock = T0;
const ctx = async (): Promise<A.ActionCtx> => ({ now: clock, uid, bodyweightKg: 82, equipment: HOME_GYM, history: await loadHistory() });

async function start(minutes = 45, templateId = 'push_a'): Promise<WorkoutState> {
  const plan = planSession({ now: clock, history: await loadHistory(), profile: PROFILE, equipment: HOME_GYM, minutes, mode: 'auto', templateId, emomHistory: await loadEmomHistory() });
  const ev: WorkoutEvent = { id: uid(), sessionId: `s-${uid()}`, at: clock, type: 'SESSION_STARTED', plan, equipmentProfileId: 'home', readiness: null };
  return (await dispatch(null, [ev]))!;
}
async function log(s: WorkoutState, reps: number, extra: Partial<A.LogSetInput> = {}): Promise<WorkoutState> {
  clock += 60_000;
  return (await dispatch(s, A.logSet(s, { reps, source: 'manual', ...extra }, await ctx())))!;
}

beforeEach(async () => {
  setDb(new ForgeDB(`forge-codex-review-${Math.random()}`));
  await saveProfile(PROFILE);
  await saveEquipment(HOME_GYM);
  clock = T0;
});

it('routes a stale set by track key after replanning or rejects it if its exercise is gone', async () => {
  let s = await start();
  for (const reps of [4, 4, 4, 4]) s = await log(s, reps);
  const snapshot = s;
  expect(snapshot.current).toBe(1);
  const dips = snapshot.exercises[1]!.plan;
  expect(dips.exerciseId).toBe('dips');

  s = (await dispatch(s, A.timeLeft(s, 6, await ctx())))!;
  expect(s.exercises.map((ex) => ex.plan.trackKey)).not.toEqual(snapshot.exercises.map((ex) => ex.plan.trackKey));
  const events = A.logSet(snapshot, { reps: 8, source: 'manual' }, await ctx());
  const logged = events.find((event) => event.type === 'SET_LOGGED')!;
  expect(logged).toBeDefined();

  const result = await dispatchDetailed(s, events);
  const after = result.state!;
  const stored = after.sets.find((set) => set.id === logged.set.id);
  if (s.exercises.some((ex) => ex.plan.trackKey === dips.trackKey)) {
    expect(stored).toBeDefined();
    expect(after.exercises[stored!.exerciseIndex]?.plan.trackKey).toBe(dips.trackKey);
  } else {
    expect(stored).toBeUndefined();
    expect(result.rejected).toContainEqual(logged);
  }
  for (const set of after.sets.filter((set) => set.type === 'work')) {
    expect(set.exerciseId).toBe(after.exercises[set.exerciseIndex]?.plan.exerciseId);
  }
});

it('keeps logged bench sets on the stopped bench exercise after replacement', async () => {
  const s = await log(await start(), 4);
  const benchSet = workSetsOf(s, s.current)[0]!;
  const c = await ctx();
  const replacement = A.replacementOptions(s, c)[0]!;
  expect(replacement).toBeDefined();

  const after = (await dispatch(s, A.replaceExercise(s, replacement, c)))!;
  const stored = after.sets.find((set) => set.id === benchSet.id);
  expect(stored).toBeDefined();
  const bench = after.exercises[stored!.exerciseIndex]!;
  expect(bench.plan.exerciseId).toBe('bench_press');
  expect(bench.status).toBe('stopped');
  expect(after.exercises[after.current]?.plan.exerciseId).toBe(replacement.exerciseId);
  expect(workSetsOf(after, after.current)).toHaveLength(0);
});

it('rejects an exercise state update built before a set correction', async () => {
  const s = await log(await start(), 7);
  const c = await ctx();
  const eRir = A.addRir(s, 3, c);
  const update = eRir.find((event) => event.type === 'EXERCISE_STATE_SET');
  expect(update).toBeDefined();

  const corrected = (await dispatch(s, A.correctLast(s, { reps: 4 }, c)))!;
  expect(workSetsOf(corrected, 0)[0]?.reps).toBe(4);
  const result = await dispatchDetailed(corrected, eRir);
  expect(result.rejected).toContainEqual(update);
});

it('uses the spoken repetition unit and preserves the dips reading without units', () => {
  const dips: VoiceContext = { phase: 'set', loadType: 'added', measure: 'reps', plannedLoad: 20, targetReps: 8, bodyweightKg: 82 };
  const perHand: VoiceContext = { ...dips, loadType: 'perHand', plannedLoad: 12 };

  expect(parse('12 mal 8 Wiederholungen', perHand).command).toMatchObject({ kind: 'log_set', reps: 8, load: 12 });
  expect(parse('8 mal 20', dips).command).toMatchObject({ kind: 'log_set', reps: 8, load: 20 });
});

it('plans push_b without duplicate exercise IDs when vacation equipment is empty', () => {
  const plan = planSession({
    equipment: { ...VACATION, items: [] },
    mode: 'auto',
    templateId: 'push_b',
    minutes: 45,
    now: T0 + DAY,
    history: historyWithVerifiedLog(),
    profile: PROFILE,
  });
  const exerciseIds = plan.exercises.map((ex) => ex.exerciseId);
  expect(new Set(exerciseIds).size).toBe(exerciseIds.length);
});
