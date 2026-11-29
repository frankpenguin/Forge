/** Regressionstests zu Feedback aus dem Praxistest (docs/Feedback.md). */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { ForgeDB, setDb } from '../src/data/db';
import { addHistoricSet, dispatch, loadHistory, saveProfile, saveEquipment } from '../src/data/repo';
import { sessionRecap } from '../src/engine/recap';
import * as A from '../src/workout/actions';
import type { WorkoutEvent } from '../src/workout/machine';
import { planSession } from '../src/engine/planner';
import { DAY, HOME_GYM, PROFILE, T0, historyWithVerifiedLog } from './helpers';

const NO_DB = { ...HOME_GYM, items: HOME_GYM.items.filter((i) => i !== 'dumbbells' && i !== 'cable'), dumbbellsKg: [] };
let n = 0;
const uid = () => `f${++n}`;

beforeEach(async () => {
  setDb(new ForgeDB(`forge-fb-${Math.random()}`));
  await saveProfile(PROFILE);
  await saveEquipment(NO_DB);
});

it('F5: Band-Curls lassen sich durch Curls mit Gewicht ersetzen, auch ohne erfasste Kurzhanteln', async () => {
  const history = await loadHistory();
  const plan = planSession({ now: T0, history, profile: PROFILE, equipment: NO_DB, minutes: 90, mode: 'auto', templateId: 'pull_a' });
  const idx = plan.exercises.findIndex((e) => e.exerciseId === 'band_curl');
  expect(idx).toBeGreaterThanOrEqual(0);
  const ev: WorkoutEvent = { id: uid(), sessionId: 'S', at: T0, type: 'SESSION_STARTED', plan, equipmentProfileId: 'home', readiness: null };
  const s = (await dispatch(null, [ev]))!;
  const ctx = { now: T0, uid, bodyweightKg: 82, equipment: NO_DB, history };
  expect(A.replacementOptions(s, ctx, idx).some((o) => o.exerciseId === 'biceps_curl')).toBe(false);
  const all = A.replacementOptions(s, ctx, idx, { anyEquipment: true });
  const curl = all.find((o) => o.exerciseId === 'biceps_curl' || o.exerciseId === 'hammer_curl');
  expect(curl).toBeDefined();
  expect(curl!.notes).toContain('Equipment nicht im Profil');
  const after = (await dispatch(s, A.replaceExercise(s, curl!, ctx, idx)))!;
  expect(after.exercises[idx]!.plan.exerciseId).toBe(curl!.exerciseId);
  // Behelfsgewicht direkt setzen
  const sel = (await dispatch(after, A.selectExercise(after, idx, ctx)))!;
  const withLoad = (await dispatch(sel, A.changeLoad(sel, { absolute: 7 }, ctx)))!;
  expect(withLoad.exercises[idx]!.load).toBe(7);
});

it('F7: Sätze nach dem Training nachtragen → in Historie, eigene Spur, fliesst in Progression', async () => {
  const history = await loadHistory();
  const plan = planSession({ now: T0, history, profile: PROFILE, equipment: NO_DB, minutes: 90, mode: 'auto', templateId: 'pull_a' });
  const ev: WorkoutEvent = { id: uid(), sessionId: 'S7', at: T0, type: 'SESSION_STARTED', plan, equipmentProfileId: 'home', readiness: null };
  let s = (await dispatch(null, [ev]))!;
  const ctx = { now: T0 + 60_000, uid, bodyweightKg: 82, equipment: NO_DB, history };
  s = (await dispatch(s, A.logSet(s, { reps: 4, source: 'manual' }, ctx)))!;
  s = (await dispatch(s, A.finish(s, { ...ctx, now: T0 + 120_000 })))!;
  for (let i = 0; i < 3; i++) await addHistoricSet({ id: uid(), sessionId: 'S7', exerciseId: 'biceps_curl', reps: 10, seconds: null, load: 7, rir: null });
  const h = await loadHistory();
  const curls = h.sets.filter((x) => x.sessionId === 'S7' && x.exerciseId === 'biceps_curl');
  expect(curls).toHaveLength(3);
  expect(curls.map((c) => c.setNumber)).toEqual([1, 2, 3]);
  expect(curls[0]!.trackKey).toBe('biceps_curl@8-12');
  const r = sessionRecap(h, 'S7', NO_DB, T0 + DAY, 'ppl');
  const curl = r.items.find((i) => i.exerciseId === 'biceps_curl');
  expect(curl).toBeDefined();
  expect(curl!.done).toContain('10/10/10');
  expect(curl!.next.load).toBe(7);
});

it('F8: Coach-Recap nennt das Ziel fürs nächste Mal (regelbasiert)', () => {
  const h = historyWithVerifiedLog();
  const r = sessionRecap(h, h.sessions[0]!.id, HOME_GYM, T0 + DAY, 'ppl');
  const bench = r.items.find((i) => i.exerciseId === 'bench_press')!;
  expect(bench.done).toBe('75 kg, 3/4/3/4');
  expect(bench.next.targets).toEqual([4, 4, 4, 4]);
  const dips = r.items.find((i) => i.exerciseId === 'dips')!;
  expect(dips.next.targets).toEqual([8, 8, 8, 8]);
  expect(r.nextTemplateName).toBe('Pull A');
});
