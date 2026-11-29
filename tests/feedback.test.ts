/** Regressionstests zu Feedback aus dem Praxistest (docs/Feedback.md). */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { ForgeDB, setDb } from '../src/data/db';
import { dispatch, loadHistory, saveProfile, saveEquipment } from '../src/data/repo';
import * as A from '../src/workout/actions';
import type { WorkoutEvent } from '../src/workout/machine';
import { planSession } from '../src/engine/planner';
import { HOME_GYM, PROFILE, T0 } from './helpers';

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
