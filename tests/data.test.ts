/**
 * Datenschicht und Workout-Ablauf (Fall H, Fall M, Backup/Restore, Timer, Duplikatschutz).
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ForgeDB, setDb, db } from '../src/data/db';
import { dispatch, recoverActiveSession, loadHistory, loadEmomHistory, saveProfile, saveEquipment } from '../src/data/repo';
import { exportBackup, importBackup, exportCsv } from '../src/data/backup';
import * as A from '../src/workout/actions';
import { applyCommand, voiceContextFor } from '../src/workout/voiceBridge';
import { parse } from '../src/voice/parser';
import { restRemainingMs, workSetsOf, type WorkoutEvent, type WorkoutState } from '../src/workout/machine';
import { planSession } from '../src/engine/planner';
import { chooseTemplate } from '../src/engine/cycle';
import { HOME_GYM, PROFILE, T0, DAY } from './helpers';

let n = 0;
const uid = () => `u${++n}`;
let clock = T0;
const ctx = async (): Promise<A.ActionCtx> => ({ now: clock, uid, bodyweightKg: 82, equipment: HOME_GYM, history: await loadHistory() });

async function start(minutes = 45, templateId: string | null = 'push_a', mode: 'auto' | 'emom' = 'auto'): Promise<WorkoutState> {
  const history = await loadHistory();
  const plan = planSession({ now: clock, history, profile: PROFILE, equipment: HOME_GYM, minutes, mode, templateId, emomHistory: await loadEmomHistory() });
  const ev: WorkoutEvent = { id: uid(), sessionId: `session-${uid()}`, at: clock, type: 'SESSION_STARTED', plan, equipmentProfileId: 'home', readiness: null };
  return (await dispatch(null, [ev]))!;
}

async function log(s: WorkoutState, reps: number, extra: Partial<A.LogSetInput> = {}): Promise<WorkoutState> {
  clock += 60_000;
  return (await dispatch(s, A.logSet(s, { reps, source: 'manual', ...extra }, await ctx())))!;
}

beforeEach(async () => {
  setDb(new ForgeDB(`forge-test-${Math.random()}`));
  await saveProfile(PROFILE);
  await saveEquipment(HOME_GYM);
  clock = T0;
});

describe('Fall M – kein Verlust bestätigter Sätze', () => {
  it('nach "Absturz" (DB neu geöffnet) sind alle Sätze, Übung und Pausen-Deadline wiederhergestellt', async () => {
    let s = await start();
    s = await log(s, 4);
    s = await log(s, 4);
    s = await log(s, 3);
    const restEnds = s.rest!.endsAt;
    const name = db().name;
    db().close();
    setDb(new ForgeDB(name)); // App neu gestartet
    const r = await recoverActiveSession();
    expect(r).not.toBeNull();
    expect(workSetsOf(r!, 0).map((x) => x.reps)).toEqual([4, 4, 3]);
    expect(r!.current).toBe(0);
    expect(r!.rest!.endsAt).toBe(restEnds);
    expect(r!.exercises[0]!.load).toBe(s.exercises[0]!.load);
  });

  it('dasselbe Ereignis zweimal gespeichert → nur ein Satz (Duplikatschutz)', async () => {
    let s = await start();
    const ev = A.logSet(s, { reps: 4, source: 'manual' }, await ctx());
    s = (await dispatch(s, ev))!;
    s = (await dispatch(s, ev))!;
    expect(workSetsOf(s, 0)).toHaveLength(1);
    expect(await db().sets.count()).toBe(1);
  });

  it('parallele Schreibvorgänge laufen seriell, nichts geht verloren', async () => {
    const s = await start();
    const c = await ctx();
    const e1 = A.logSet(s, { reps: 4, source: 'manual' }, { ...c, now: clock + 1000 });
    const e2 = A.addRir(s, 2, c);
    await Promise.all([dispatch(s, e1), dispatch(s, e1)]);
    expect(await db().sets.count()).toBe(1);
    expect(e2).toHaveLength(0); // kein Satz vorhanden zum Zeitpunkt
  });

  it('Gerät verliert Internet: kein Einfluss (keine Netzwerkzugriffe in Engine und Datenschicht)', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = (() => {
      throw new Error('offline');
    }) as typeof fetch;
    try {
      let s = await start();
      s = await log(s, 4);
      expect(workSetsOf(s, 0)).toHaveLength(1);
    } finally {
      globalThis.fetch = orig;
    }
  });
});

describe('Live-Workout-Ablauf', () => {
  it('Satz → Empfehlung → Pause startet automatisch; nach 4 Sätzen nächste Übung', async () => {
    let s = await start();
    expect(s.exercises[0]!.plan.exerciseId).toBe('bench_press');
    for (const r of [4, 4, 4]) s = await log(s, r);
    expect(s.rest).not.toBeNull();
    expect(s.lastMessage).toContain('4 Wiederholungen mit 75 Kilo erfasst');
    s = await log(s, 4);
    expect(s.exercises[0]!.status).toBe('done');
    expect(s.current).toBe(1);
    expect(s.exercises[1]!.plan.exerciseId).toBe('dips');
  });

  it('RIR-Nachfrage nur wenn relevant, Antwort wird dem Satz zugeordnet', async () => {
    let s = await start();
    s = await log(s, 5);
    expect(s.awaitRirFor).not.toBeNull();
    const target = s.awaitRirFor!;
    s = (await dispatch(s, A.addRir(s, 2, await ctx())))!;
    expect(s.sets.find((x) => x.id === target)!.rir).toBe(2);
    expect(s.awaitRirFor).toBeNull();
  });

  it('Korrektur und Rückgängig', async () => {
    let s = await start();
    s = await log(s, 4);
    s = (await dispatch(s, A.correctLast(s, { reps: 3 }, await ctx())))!;
    expect(workSetsOf(s, 0)[0]!.reps).toBe(3);
    s = (await dispatch(s, A.undoLast(s, await ctx())))!;
    expect(workSetsOf(s, 0)).toHaveLength(0);
    expect(await db().sets.count()).toBe(0);
  });

  it('Schmerz → Übung gestoppt, nächste Übung aktiv, keine Steigerung', async () => {
    let s = await start();
    s = await log(s, 4, { flags: ['pain'] });
    expect(s.exercises[0]!.status).toBe('stopped');
    expect(s.painToday).toBe(true);
    expect(s.current).toBe(1);
  });

  it('Pause/Fortsetzen verschiebt Pausen-Deadline; Restzeit aus Zeitstempeln (App-Wechsel)', async () => {
    let s = await start();
    s = await log(s, 4);
    const before = s.rest!.endsAt;
    expect(restRemainingMs(s, clock + 30_000)).toBe(before - clock - 30_000);
    clock += 10_000;
    s = (await dispatch(s, A.pause(s, await ctx())))!;
    clock += 120_000;
    s = (await dispatch(s, A.resume(s, await ctx())))!;
    expect(s.rest!.endsAt).toBe(before + 120_000);
  });

  it('"nur noch zehn Minuten" per Sprache → Plan gekürzt, erledigte Sätze bleiben', async () => {
    let s = await start();
    s = await log(s, 4);
    s = await log(s, 4);
    const r = applyCommand(s, parse('Ich habe nur noch zehn Minuten', voiceContextFor(s, false, 82)), await ctx(), null);
    s = (await dispatch(s, r.events))!;
    expect(workSetsOf(s, 0)).toHaveLength(2);
    expect(s.exercises[0]!.plan.exerciseId).toBe('bench_press');
    expect(s.exercises.length).toBeLessThan(5);
  });

  it('Sprach-Dropsatz: zwei verknüpfte Einträge (Fall D)', async () => {
    let s = await start();
    for (const r of [4, 4, 4, 4]) s = await log(s, r);
    for (const r of [8, 8, 8]) s = await log(s, r);
    const res = applyCommand(s, parse('Sechs mit zwanzig Kilo und acht ohne Gewicht', voiceContextFor(s, false, 82)), await ctx(), null);
    s = (await dispatch(s, res.events))!;
    const dips = s.sets.filter((x) => x.exerciseId === 'dips');
    const main = dips.find((x) => x.type === 'work' && x.reps === 6)!;
    const drop = dips.find((x) => x.type === 'drop')!;
    expect(main.load).toBe(20);
    expect(drop.parentSetId).toBe(main.id);
    expect(drop.load).toBe(0);
    expect(drop.reps).toBe(8);
  });

  it('unsichere Spracheingabe wird nicht gespeichert, sondern bestätigt (Fall L)', async () => {
    const s = await start();
    const r = applyCommand(s, parse('Acht mit zwanzig', voiceContextFor(s, false, 82)), await ctx(), null);
    expect(r.events).toHaveLength(0);
    expect(r.pending).not.toBeNull();
    expect(r.speak).toContain('Geplant waren 75 Kilo');
    const r2 = applyCommand(s, parse('ja', voiceContextFor(s, true, 82)), await ctx(), r.pending);
    expect(r2.events.length).toBeGreaterThan(0);
  });

  it('Teiltraining (Fall H): Abbruch nach Bankdrücken + Dips → partial, Kernbelastung erreicht, Zyklus rückt vor', async () => {
    let s = await start();
    for (const r of [4, 4, 4, 4]) s = await log(s, r);
    for (const r of [8, 8, 8, 6]) s = await log(s, r);
    s = (await dispatch(s, A.finish(s, await ctx())))!;
    expect(s.status).toBe('partial');
    expect(s.coreCompleted).toBe(true);
    const h = await loadHistory();
    expect(h.sets.filter((x) => x.type === 'work')).toHaveLength(8);
    expect(chooseTemplate(h, 'ppl', clock + DAY).templateId).toBe('pull_a');
  });

  it('nächste Einheit basiert auf der letzten (Bank 4/4/4/4 erreicht → 5/5/4/4)', async () => {
    let s = await start();
    for (const r of [4, 4, 4, 4]) s = await log(s, r);
    s = (await dispatch(s, A.finish(s, await ctx())))!;
    clock += 6 * DAY;
    const plan = planSession({ now: clock, history: await loadHistory(), profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: 'push_a' });
    expect(plan.exercises[0]!.targets).toEqual([5, 5, 4, 4]);
    expect(plan.exercises[0]!.load).toBe(75);
  });
});

describe('EMOM-Ablauf (Fall J)', () => {
  it('98 Wiederholungen werden pro Runde gespeichert und beeinflussen die nächste EMOM', async () => {
    let s = await start(15, 'push_a');
    expect(s.emom).not.toBeNull();
    s = (await dispatch(s, A.startEmom(s, await ctx())))!;
    // Push-EMOM: abwechselnd Dips / Pike – hier nur Rundenlogik prüfen
    const rounds = s.emom!.plan.rounds * s.emom!.plan.slots.filter((x) => !x.rest).length;
    for (let i = 0; i < rounds; i++) {
      clock += 60_000;
      s = (await dispatch(s, A.logEmomRound(s, { reps: s.emom!.slotTargets[i % s.emom!.plan.slots.length]!, source: 'manual' }, await ctx())))!;
    }
    expect(s.emom!.finished).toBe(true);
    s = (await dispatch(s, A.finish(s, await ctx())))!;
    expect(s.status).toBe('completed');
    const runs = await loadEmomHistory();
    expect(runs.size).toBe(1);
    clock += 2 * DAY;
    const plan = planSession({ now: clock, history: await loadHistory(), profile: PROFILE, equipment: HOME_GYM, minutes: 15, mode: 'emom', templateId: 'push_a', emomHistory: runs });
    expect(plan.emom!.reasonCodes).toContain('EMOM_ALL_HIT_ADD_REPS');
  });
});

describe('Backup und Wiederherstellung', () => {
  async function seed(): Promise<void> {
    let s = await start();
    for (const r of [4, 4, 3, 4]) s = await log(s, r);
    await dispatch(s, A.finish(s, await ctx()));
  }

  it('Export → alles löschen → Import (ersetzen) → identische Historie', async () => {
    await seed();
    const b = await exportBackup(clock);
    const before = await loadHistory();
    for (const t of db().tables) await t.clear();
    expect(await db().sets.count()).toBe(0);
    const rep = await importBackup(JSON.stringify(b), 'replace');
    expect(rep.ok).toBe(true);
    const after = await loadHistory();
    expect(after.sets.length).toBe(before.sets.length);
    expect(after.sessions.map((x) => x.id)).toEqual(before.sessions.map((x) => x.id));
    expect(JSON.stringify(after.sets.sort((a, b) => a.id.localeCompare(b.id)))).toBe(JSON.stringify(before.sets.sort((a, b) => a.id.localeCompare(b.id))));
  });

  it('Import zusammenführen ist idempotent (keine Duplikate)', async () => {
    await seed();
    const b = JSON.stringify(await exportBackup(clock));
    const r = await importBackup(b, 'merge');
    expect(r.ok).toBe(true);
    expect(r.added).toBe(0);
    expect(r.skipped).toBeGreaterThan(0);
    expect(await db().sets.count()).toBe(4);
  });

  it('veränderte Datei wird abgelehnt, nichts wird verändert', async () => {
    await seed();
    const b = await exportBackup(clock);
    (b.data.sets[0] as { reps: number }).reps = 99;
    const r = await importBackup(JSON.stringify(b), 'replace');
    expect(r.ok).toBe(false);
    expect(r.error).toContain('Prüfsumme');
    expect(await db().sets.count()).toBe(4);
  });

  it('ungültige Dateien werden sauber abgelehnt', async () => {
    expect((await importBackup('kein json', 'merge')).ok).toBe(false);
    expect((await importBackup('{"format":"anders"}', 'merge')).ok).toBe(false);
  });

  it('CSV mit Kopfzeile, Semikolon und Dezimalkomma', async () => {
    await seed();
    const csv = await exportCsv();
    const lines = csv.split('\r\n');
    expect(lines[0]!.startsWith('﻿Datum;')).toBe(true);
    expect(lines).toHaveLength(5);
    expect(lines[1]).toContain('Bankdrücken');
  });
});
