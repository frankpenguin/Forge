/**
 * Regressionstests für die Befunde der unabhängigen Code-Prüfung (28.11.2026).
 * Jeder Test reproduziert den ursprünglichen Fehler und prüft das korrigierte Verhalten.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ForgeDB, setDb, db } from '../src/data/db';
import { dispatch, dispatchDetailed, loadHistory, loadEmomHistory, saveProfile, saveEquipment } from '../src/data/repo';
import { importBackup, exportBackup } from '../src/data/backup';
import * as A from '../src/workout/actions';
import { applyCommand, voiceContextFor } from '../src/workout/voiceBridge';
import { parse, type VoiceContext } from '../src/voice/parser';
import { workSetsOf, type WorkoutEvent, type WorkoutState } from '../src/workout/machine';
import { planSession } from '../src/engine/planner';
import { nextTarget } from '../src/engine/progression';
import { emptyHistory } from '../src/engine/history';
import { TEMPLATE_BY_ID } from '../src/engine/library';
import { addSession, HOME_GYM, PROFILE, T0 } from './helpers';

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
  setDb(new ForgeDB(`forge-review-${Math.random()}`));
  await saveProfile(PROFILE);
  await saveEquipment(HOME_GYM);
  clock = T0;
});

describe('Befund 1 – Doppeltipp', () => {
  it('zwei Erfassungen auf demselben (veralteten) Zustand → nur ein Satz', async () => {
    const s = await start();
    const c = await ctx();
    const e1 = A.logSet(s, { reps: 4, source: 'manual' }, c);
    const e2 = A.logSet(s, { reps: 4, source: 'manual' }, c);
    await dispatch(s, e1);
    const r = await dispatchDetailed(s, e2);
    expect(await db().sets.count()).toBe(1);
    expect(r.rejected.some((e) => e.type === 'SET_LOGGED')).toBe(true);
  });
  it('EMOM: dieselbe Runde zweimal → nur ein Ergebnis', async () => {
    let s = await start(10);
    s = (await dispatch(s, A.startEmom(s, await ctx())))!;
    const c = await ctx();
    await dispatch(s, A.logEmomRound(s, { reps: 8, source: 'manual' }, c));
    const after = (await dispatch(s, A.logEmomRound(s, { reps: 8, source: 'manual' }, c)))!;
    expect(after.emom!.results).toHaveLength(1);
    expect(after.sets.filter((x) => x.type === 'emom')).toHaveLength(1);
  });
  it('zweimal "+2,5" schnell hintereinander → +5 kg', async () => {
    const s = await start();
    const c = await ctx();
    const a = A.changeLoad(s, { delta: 2.5 }, c);
    const b = A.changeLoad(s, { delta: 2.5 }, c);
    await dispatch(s, a);
    const r = (await dispatch(s, b))!;
    expect(r.exercises[0]!.load).toBe(80);
  });
});

describe('Befund 2/8 – Korrektur, Rückgängig und RIR berechnen den Übungszustand neu', () => {
  it('Tippfehler "9" (Steigerung) → Korrektur auf 2 → Last zurück auf Reduktion, keine Steigerung', async () => {
    let s = await start();
    s = await log(s, 9);
    expect(s.exercises[0]!.load).toBe(77.5);
    s = (await dispatch(s, A.correctLast(s, { reps: 2 }, await ctx())))!;
    expect(s.exercises[0]!.intraIncreases).toBe(0);
    expect(s.exercises[0]!.load!).toBeLessThan(75);
  });
  it('Tippfehler "9" → Rückgängig → Last wieder 75, Steigerung zurückgesetzt', async () => {
    let s = await start();
    s = await log(s, 9);
    s = (await dispatch(s, A.undoLast(s, await ctx())))!;
    expect(s.exercises[0]!.load).toBe(75);
    expect(s.exercises[0]!.intraIncreases).toBe(0);
  });
  it('RIR-Antwort 4 auf "Wie viele wären noch gegangen?" → Steigerung wird angewandt', async () => {
    let s = await start();
    s = await log(s, 5);
    expect(s.awaitRirFor).not.toBeNull();
    s = (await dispatch(s, A.addRir(s, 4, await ctx())))!;
    expect(s.exercises[0]!.load).toBe(77.5);
  });
});

describe('Befund 3 – kein ungeprüfter Lastsprung', () => {
  it('nur grobe Scheiben (2×10, 2×20), Bank 40 kg × 8 → keine +50 %', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 40, reps: [8, 8, 8, 8] }] });
    const eq = { ...HOME_GYM, plates: [{ kg: 10, count: 2 }, { kg: 20, count: 2 }] };
    const t = nextTarget({ prescription: TEMPLATE_BY_ID.get('push_a')!.exercises[0]!, history: h, equipment: eq });
    expect(t.load!).toBeLessThanOrEqual(44);
  });
});

describe('Befund 4/5/6 – Sprache', () => {
  const CONF: VoiceContext = { phase: 'await_confirm', loadType: 'external', measure: 'reps', plannedLoad: 75, targetReps: 4, bodyweightKg: 82 };
  const DIPS: VoiceContext = { phase: 'set', loadType: 'added', measure: 'reps', plannedLoad: 20, targetReps: 8, bodyweightKg: 82 };
  const SMALL: VoiceContext = { phase: 'set', loadType: 'perHand', measure: 'reps', plannedLoad: 10, targetReps: 10, bodyweightKg: 82 };
  it.each(['passt nicht', 'stimmt überhaupt nicht', 'nein danke', 'nicht richtig'])('«%s» bestätigt nie', (t) => {
    expect(parse(t, CONF).command.kind).not.toBe('confirm');
  });
  it('«ja aber sieben» → neue Eingabe, keine Bestätigung', () => {
    expect(parse('ja aber sieben', CONF).command.kind).not.toBe('confirm');
  });
  it('«acht mit zwanzig, zwei mehr wären gegangen» → Satz + RIR, keine Gewichtsänderung', () => {
    const c = parse('acht mit zwanzig, zwei mehr wären gegangen', DIPS).command;
    expect(c.kind).toBe('log_set');
    if (c.kind === 'log_set') {
      expect(c.reps).toBe(8);
      expect(c.rir).toBe(2);
    }
  });
  it.each(['acht mit zwanzig, keine Schmerzen', 'acht mit zwanzig, schmerzfrei', 'zehn mit zwanzig, nicht übel'])('«%s» ist keine Beschwerde', (t) => {
    const c = parse(t, DIPS).command;
    expect(c.kind).toBe('log_set');
  });
  it('echte Beschwerden werden weiterhin erkannt', () => {
    expect(parse('Schulter tut weh', DIPS).command.kind).toBe('pain');
    expect(parse('mir ist übel', DIPS).command.kind).toBe('symptom');
  });
  it('«zehn zwölf» bei 10 kg / Ziel 10: beide Lesarten möglich → Rückfrage', () => {
    expect(parse('zehn zwölf', SMALL).needsConfirmation).toBe(true);
  });
  it('«noch einer» → Rückfrage statt stiller 1-Wdh.-Satz', () => {
    expect(parse('noch einer', { ...DIPS, phase: 'rest' }).needsConfirmation).toBe(true);
  });
  it('«zwanzig Kilo» → Nachfrage ohne Ja-Option, nichts gespeichert', async () => {
    const s = await start();
    const r = applyCommand(s, parse('zwanzig Kilo', voiceContextFor(s, false, 82)), await ctx(), null);
    expect(r.pending).toBeNull();
    expect(r.events).toHaveLength(0);
    expect(r.speak).toContain('Wie viele');
  });
  it('Satz ohne Wiederholungen wird nie gespeichert', async () => {
    const s = await start();
    expect(A.logSet(s, { reps: null, source: 'voice' }, await ctx())).toHaveLength(0);
  });
});

describe('Befund 7 – Kürzen ordnet Sätze nie einer anderen Übung zu', () => {
  it('Dips-Satz bleibt bei Dips, auch wenn Dips gestrichen werden', async () => {
    let s = await start();
    for (const r of [4, 4, 4, 4]) s = await log(s, r);
    s = await log(s, 8); // 1 Satz Dips
    s = (await dispatch(s, A.timeLeft(s, 4, await ctx())))!;
    for (const [i, ex] of s.exercises.entries()) {
      for (const st of workSetsOf(s, i)) expect(st.exerciseId, `Übung ${i}`).toBe(ex.plan.exerciseId);
    }
    const dips = s.exercises.find((x) => x.plan.exerciseId === 'dips');
    expect(dips).toBeDefined();
  });
  it('"2 min" mitten in Bankdrücken → laufende Übung bleibt mit Sätzen erhalten, Einheit = Teiltraining', async () => {
    let s = await start();
    s = await log(s, 4);
    s = await log(s, 4);
    s = (await dispatch(s, A.timeLeft(s, 2, await ctx())))!;
    expect(workSetsOf(s, s.exercises.findIndex((x) => x.plan.exerciseId === 'bench_press'))).toHaveLength(2);
    s = (await dispatch(s, A.finish(s, await ctx())))!;
    expect(s.status).toBe('partial');
  });
});

describe('Befund 9 – EMOM-Rückgängig', () => {
  it('Runde rückgängig → auch aus Ergebnissen und EMOM-Historie entfernt', async () => {
    let s = await start(10);
    s = (await dispatch(s, A.startEmom(s, await ctx())))!;
    clock += 60_000;
    s = (await dispatch(s, A.logEmomRound(s, { reps: 8, source: 'manual' }, await ctx())))!;
    clock += 60_000;
    s = (await dispatch(s, A.logEmomRound(s, { reps: 6, source: 'manual' }, await ctx())))!;
    s = (await dispatch(s, A.undoLast(s, await ctx())))!;
    expect(s.emom!.results).toHaveLength(1);
    expect(s.sets.filter((x) => x.type === 'emom')).toHaveLength(1);
    const runs = await loadEmomHistory();
    expect([...runs.values()][0]!.results).toHaveLength(1);
  });
});

describe('Befund 10 – kein "erfasst" für nicht gespeicherte Sätze', () => {
  it('Satz nach Trainingsende wird abgewiesen und gemeldet', async () => {
    let s = await start();
    s = await log(s, 4);
    const stale = s;
    await dispatch(s, A.finish(s, await ctx()));
    const r = await dispatchDetailed(stale, A.logSet(stale, { reps: 4, source: 'manual' }, await ctx()));
    expect(r.rejected.some((e) => e.type === 'SET_LOGGED')).toBe(true);
    expect(await db().sets.count()).toBe(1);
  });
});

describe('Kleinere Befunde', () => {
  it('Symptom-Flag beendet die Einheit', async () => {
    let s = await start();
    s = await log(s, 4, { flags: ['symptom'] });
    expect(s.status === 'partial' || s.status === 'completed').toBe(true);
  });
  it('Backup mit kaputter Struktur → saubere Fehlermeldung', async () => {
    const b = await exportBackup(clock);
    (b.data as unknown as Record<string, unknown>).sets = 'kaputt';
    const r = await importBackup(JSON.stringify(b), 'merge');
    expect(r.ok).toBe(false);
  });
});
