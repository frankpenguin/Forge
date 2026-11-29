/** Regressionstests zur Codex-Prüfung der Änderungen F1–F8 (29.11.2026): Sätze nachtragen und Recap. */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { ForgeDB, setDb } from '../src/data/db';
import { addBodyweight, addHistoricSets, deleteHistoricSet, dispatch, loadHistory, recoverActiveSession, saveEquipment, saveProfile } from '../src/data/repo';
import { sessionRecap } from '../src/engine/recap';
import { emptyHistory } from '../src/engine/history';
import { trackKeyOf } from '../src/engine/library';
import { planSession } from '../src/engine/planner';
import * as A from '../src/workout/actions';
import type { WorkoutEvent, WorkoutState } from '../src/workout/machine';
import { DAY, HOME_GYM, PROFILE, T0, addSession } from './helpers';

let n = 0;
const uid = () => `r${++n}`;

beforeEach(async () => {
  setDb(new ForgeDB(`forge-f7-${Math.random()}`));
  await saveProfile(PROFILE);
  await saveEquipment(HOME_GYM);
});

/** Push A starten, `benchSets` Bankdrücksätze erfassen, beenden. */
async function finishedPushA(sessionId: string, benchSets: number, bodyweightKg = 82): Promise<WorkoutState> {
  const history = await loadHistory();
  const plan = planSession({ now: T0, history, profile: PROFILE, equipment: HOME_GYM, minutes: 90, mode: 'auto', templateId: 'push_a' });
  const start: WorkoutEvent = { id: uid(), sessionId, at: T0, type: 'SESSION_STARTED', plan, equipmentProfileId: 'home', readiness: null };
  let s = (await dispatch(null, [start]))!;
  for (let i = 0; i < benchSets; i++) {
    const ctx = { now: T0 + (i + 1) * 300_000, uid, bodyweightKg, equipment: HOME_GYM, history };
    s = (await dispatch(s, A.logSet(s, { reps: 4, source: 'manual' }, ctx)))!;
  }
  const ctx = { now: T0 + 3_600_000, uid, bodyweightKg, equipment: HOME_GYM, history };
  return (await dispatch(s, A.finish(s, ctx)))!;
}

const curls = { exerciseId: 'biceps_curl', reps: 10, seconds: null, load: 7, rir: null };

it('Codex 1: Nachgetragene Sätze überleben ein späteres Ereignis derselben Einheit', async () => {
  const s = await finishedPushA('S1', 1);
  await addHistoricSets({ sessionId: 'S1', ...curls }, ['c1', 'c2']);
  const original = s.sets.find((x) => x.type === 'work')!;
  const corr: WorkoutEvent = { id: uid(), sessionId: 'S1', at: T0 + 4_000_000, type: 'SET_CORRECTED', setId: original.id, patch: { reps: 5 } };
  const after = await dispatch(s, [corr]);
  expect(after!.sets.find((x) => x.id === original.id)!.reps).toBe(5); // Korrektur wurde angewendet
  const h = await loadHistory();
  expect(h.sets.filter((x) => x.sessionId === 'S1' && x.exerciseId === 'biceps_curl').map((x) => x.id).sort()).toEqual(['c1', 'c2']);
});

it('Codex 2: Doppeltipp beim Nachtragen speichert nichts doppelt (gleiche IDs = idempotent)', async () => {
  await finishedPushA('S2', 1);
  const ids = ['b-0', 'b-1', 'b-2'];
  await Promise.all([addHistoricSets({ sessionId: 'S2', ...curls }, ids), addHistoricSets({ sessionId: 'S2', ...curls }, ids)]);
  const h = await loadHistory();
  const added = h.sets.filter((x) => x.sessionId === 'S2' && x.exerciseId === 'biceps_curl');
  expect(added).toHaveLength(3);
  expect(added.map((x) => x.setNumber).sort()).toEqual([1, 2, 3]);
});

it('Codex 3a: Nachgetragene Hauptsätze setzen die Kernbelastung (Zyklusfortschritt)', async () => {
  const s = await finishedPushA('S3', 1);
  expect(s.coreCompleted).toBe(false);
  await addHistoricSets({ sessionId: 'S3', exerciseId: 'bench_press', reps: 4, seconds: null, load: 75, rir: null }, ['p1', 'p2']);
  const rec = (await loadHistory()).sessions.find((x) => x.id === 'S3')!;
  expect(rec.coreCompleted).toBe(true);
  expect(rec.status).toBe('partial');
});

it('Codex 3b: Ohne Sätze beendete Einheit wird durch Nachtragen zum Teiltraining und bleibt im Verlauf', async () => {
  const s = await finishedPushA('S3b', 0);
  expect(s.status).toBe('abandoned');
  await addHistoricSets({ sessionId: 'S3b', ...curls }, ['x1']);
  const rec = (await loadHistory()).sessions.find((x) => x.id === 'S3b')!;
  expect(rec.status).toBe('partial');
});

it('Codex 3c: Status wird nie zurückgestuft, auch nicht durch spätere Ereignisse', async () => {
  const s = await finishedPushA('S3c', 1);
  await addHistoricSets({ sessionId: 'S3c', exerciseId: 'bench_press', reps: 4, seconds: null, load: 75, rir: null }, ['q1', 'q2']);
  const original = s.sets.find((x) => x.type === 'work')!;
  await dispatch(s, [{ id: uid(), sessionId: 'S3c', at: T0 + 4_000_000, type: 'SET_CORRECTED', setId: original.id, patch: { reps: 5 } }]);
  const rec = (await loadHistory()).sessions.find((x) => x.id === 'S3c')!;
  expect(rec.coreCompleted).toBe(true);
});

it('Codex 3d (Nachprüfung): Löschen eines Nachtrags nimmt die Kernbelastung wieder zurück', async () => {
  await finishedPushA('S3d', 1);
  await addHistoricSets({ sessionId: 'S3d', exerciseId: 'bench_press', reps: 4, seconds: null, load: 75, rir: null }, ['z1', 'z2']);
  expect((await loadHistory()).sessions.find((x) => x.id === 'S3d')!.coreCompleted).toBe(true);
  await deleteHistoricSet('z2');
  expect((await loadHistory()).sessions.find((x) => x.id === 'S3d')!.coreCompleted).toBe(false);
});

it('Codex 3e (Nachprüfung): Einziger Nachtrag gelöscht → Einheit wieder «ohne Sätze beendet»', async () => {
  await finishedPushA('S3e', 0);
  await addHistoricSets({ sessionId: 'S3e', ...curls }, ['y1']);
  expect((await loadHistory()).sessions.find((x) => x.id === 'S3e')!.status).toBe('partial');
  await deleteHistoricSet('y1');
  expect((await loadHistory()).sessions.find((x) => x.id === 'S3e')!.status).toBe('abandoned');
});

it('Codex 3f (Nachprüfung): Nach Absturz automatisch abgeschlossene Einheit bleibt nach Nachtrag abgeschlossen', async () => {
  const history = await loadHistory();
  const plan = planSession({ now: T0, history, profile: PROFILE, equipment: HOME_GYM, minutes: 90, mode: 'auto', templateId: 'push_a' });
  for (const [id, at] of [['old', T0], ['new', T0 + DAY]] as const) {
    let s = (await dispatch(null, [{ id: uid(), sessionId: id, at, type: 'SESSION_STARTED', plan, equipmentProfileId: 'home', readiness: null }]))!;
    s = (await dispatch(s, A.logSet(s, { reps: 4, source: 'manual' }, { now: at + 60_000, uid, bodyweightKg: 82, equipment: HOME_GYM, history })))!;
  }
  await recoverActiveSession(); // «old» wird ohne Abschlussereignis als Teiltraining geschlossen
  expect((await loadHistory()).sessions.find((x) => x.id === 'old')!.status).toBe('partial');
  await addHistoricSets({ sessionId: 'old', ...curls }, ['o1']);
  expect((await loadHistory()).sessions.find((x) => x.id === 'old')!.status).toBe('partial');
});

it('Codex 4a: Nachgetragener Satz nimmt das Körpergewicht der Einheit, nicht die neueste Messung', async () => {
  await finishedPushA('S4', 1, 80);
  await addBodyweight(90, T0 + 10 * DAY);
  const [dip] = await addHistoricSets({ sessionId: 'S4', exerciseId: 'dips', reps: 8, seconds: null, load: 20, rir: null }, ['d1']);
  expect(dip!.bodyweightKg).toBe(80);
});

it('Codex 4b: Ohne Satz in der Einheit gilt die letzte Messung bis Trainingsende; spätere Messungen nie', async () => {
  await finishedPushA('S4b', 0);
  await addBodyweight(79, T0 - DAY);
  await addBodyweight(90, T0 + 10 * DAY);
  const [dip] = await addHistoricSets({ sessionId: 'S4b', exerciseId: 'dips', reps: 8, seconds: null, load: 20, rir: null }, ['d2']);
  expect(dip!.bodyweightKg).toBe(79);
  setDb(new ForgeDB(`forge-f7-${Math.random()}`)); // frische Datenbank ohne frühere Messung
  await saveProfile(PROFILE);
  await saveEquipment(HOME_GYM);
  await finishedPushA('S4d', 0);
  await addBodyweight(90, T0 + 10 * DAY);
  const [dip2] = await addHistoricSets({ sessionId: 'S4d', exerciseId: 'dips', reps: 8, seconds: null, load: 20, rir: null }, ['d3']);
  expect(dip2!.bodyweightKg).toBeNull(); // unbekannt statt erfunden
});

it('Codex 5: Recap nimmt bei einer Ersatzübung die geplante Satzzahl, nicht die einer fremden Vorlage', () => {
  const h = emptyHistory();
  h.bodyweightKg = 82;
  const tk = trackKeyOf('pushup_deficit', 8, 15);
  const s = addSession(h, {
    at: T0,
    templateId: 'push_b',
    specs: [{ ex: 'pushup_deficit', range: [8, 15], load: 0, reps: [15, 15, 15] }],
    plannedOverride: [{ exerciseId: 'pushup_deficit', trackKey: tk, role: 'secondary', sets: 3, targets: [8, 8, 8], load: null }],
  });
  const r = sessionRecap(h, s.id, HOME_GYM, T0 + DAY, 'ppl');
  const item = r.items.find((i) => i.trackKey === tk)!;
  expect(item.next.sets).toBe(3); // nicht 4 aus «Urlaub Oberkörper»
  expect(item.next.reasonCodes).not.toContain('PROG_PARTIAL_HOLD');
});
