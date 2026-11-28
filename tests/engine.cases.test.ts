/**
 * Pflichtfälle A–O aus dem Handoff (Phase 1: Coaching-Simulation ohne UI).
 * Jeder Test dokumentiert Eingabe, erwartete Entscheidung und Begründungscode.
 */
import { describe, expect, it } from 'vitest';
import { nextTarget } from '../src/engine/progression';
import { decideNextSet, type SetCoachInput } from '../src/engine/setCoach';
import { planSession, replanRemaining, estimateMinutes } from '../src/engine/planner';
import { chooseTemplate } from '../src/engine/cycle';
import { evaluateEmom, summarizeEmom, type EmomPlan, type EmomRoundResult } from '../src/engine/emom';
import { analyzeStrategy } from '../src/engine/strategy';
import { exposures, emptyHistory, hardSetsByMuscle } from '../src/engine/history';
import { getExercise, TEMPLATE_BY_ID, TEMPLATES } from '../src/engine/library';
import { loadOptions } from '../src/engine/units';
import { addSession, DAY, HOME_GYM, historyWithVerifiedLog, makeSet, PROFILE, T0, VACATION, type SetSpec } from './helpers';

const pushA = TEMPLATE_BY_ID.get('push_a')!;
const benchPr = pushA.exercises[0]!;
const dipsPr = pushA.exercises[1]!;

function coachInput(spec: SetSpec, targets: number[], extra: Partial<SetCoachInput> = {}): SetCoachInput {
  const ex = getExercise(spec.ex);
  return {
    exercise: ex,
    repMin: spec.range[0],
    repMax: spec.range[1],
    targets,
    plannedLoad: spec.load,
    baseRestSec: 180,
    setsDone: spec.reps.map((_, i) => makeSet('s', spec, i, T0, 0)),
    loadOptions: loadOptions(ex, HOME_GYM),
    bodyweightKg: 82,
    mode: 'regular',
    intraIncreases: 0,
    restExtended: false,
    painToday: false,
    ...extra,
  };
}

describe('Fall A – normale Progression (Bankdrücken 75 kg, 3/4/3/4)', () => {
  it('hält 75 kg und setzt 4/4/4/4 als nächstes Ziel', () => {
    const h = historyWithVerifiedLog();
    const t = nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(75);
    expect(t.targets).toEqual([4, 4, 4, 4]);
    expect(t.reasonCodes).toContain('PROG_REPS_UP');
  });
  it('innerhalb der Einheit: 3 Wdh. im Zielbereich 3–5 → Gewicht halten', () => {
    const d = decideNextSet(coachInput({ ex: 'bench_press', range: [3, 5], load: 75, reps: [3] }, [4, 4, 4, 4]));
    expect(d.action).toBe('next_set');
    expect(d.nextLoad).toBe(75);
    expect(d.reasonCodes).toContain('ON_TARGET_HOLD');
  });
});

describe('Fall B – Wiederholungsziel erreicht (5/5/5/5, ausreichende Reserve)', () => {
  it('steigert um einen verfügbaren Schritt (+2,5 kg) und beginnt unten im Bereich', () => {
    const h = emptyHistory();
    h.bodyweightKg = 82;
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 5, 5], rir: [2, 2, 1, 1] }] });
    const t = nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(77.5);
    expect(t.targets).toEqual([3, 3, 3, 3]);
    expect(t.reasonCodes).toContain('PROG_LOAD_UP');
  });
  it('ohne 1,25-kg-Scheiben: nächster Schritt +5 kg (6,7 %) ist noch zulässig', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 5, 5] }] });
    const eq = { ...HOME_GYM, plates: HOME_GYM.plates.filter((p) => p.kg !== 1.25) };
    const t = nextTarget({ prescription: benchPr, history: h, equipment: eq });
    expect(t.load).toBe(80);
  });
  it('letzter Satz ohne Reserve (RIR 0) → einmal bestätigen statt sofort steigern', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 5, 5], rir: [2, 1, 1, 0] }] });
    const t = nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(75);
    expect(t.reasonCodes).toContain('PROG_CONFIRM_BEFORE_INCREASE');
  });
  it('Klimmzüge +7,5 kg: Steigerung bezieht Körpergewicht ein (2,5 kg ≈ 3 % Gesamtlast)', () => {
    const h = emptyHistory();
    h.bodyweightKg = 82;
    addSession(h, { at: T0, templateId: 'pull_a', specs: [{ ex: 'pullup', range: [3, 5], load: 7.5, reps: [5, 5, 5, 5] }] });
    const t = nextTarget({ prescription: TEMPLATE_BY_ID.get('pull_a')!.exercises[0]!, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(10);
  });
});

describe("Regel P3' – letzter Satz knapp darunter", () => {
  it('5/5/5/4 zweimal in Folge → Steigerung (normale Ermüdung im letzten Satz blockiert nicht dauerhaft)', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 5, 4] }] });
    expect(nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM }).load).toBe(75);
    addSession(h, { at: T0 + 7 * DAY, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 5, 4] }] });
    const t = nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(77.5);
    expect(t.reasonCodes).toContain('PROG_LOAD_UP');
  });
  it('5/5/5/4 einmal, letzter Satz mit Reserve (RIR 1) → Steigerung', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 5, 4], rir: [2, 2, 1, 1] }] });
    expect(nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM }).load).toBe(77.5);
  });
  it('5/5/4/4 → noch keine Steigerung', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 4, 4] }] });
    addSession(h, { at: T0 + 7 * DAY, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [5, 5, 4, 4] }] });
    expect(nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM }).load).toBe(75);
  });
});

describe('Fall C – normale Satzermüdung (Dips +20 kg, 8/8/8/6)', () => {
  it('kein Gewichtsabbau; nächstes Ziel 8/8/8/8 bei +20 kg', () => {
    const h = historyWithVerifiedLog();
    const t = nextTarget({ prescription: dipsPr, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(20);
    expect(t.targets).toEqual([8, 8, 8, 8]);
    expect(t.reasonCodes).not.toContain('PROG_LOAD_DOWN_REPEATED_MISS');
  });
  it('wäre der 6er-Satz nicht der letzte: Gewicht halten, Pause verlängern (normaler Abfall)', () => {
    const d = decideNextSet(coachInput({ ex: 'dips', range: [8, 10], load: 20, reps: [8, 8, 6] }, [8, 8, 8, 8], { baseRestSec: 150 }));
    expect(d.nextLoad).toBe(20);
    expect(d.reasonCodes).toContain('FATIGUE_NORMAL_EXTEND_REST');
    expect(d.restSec).toBe(210);
  });
  it('Dropsatz zählt nicht als Arbeitssatz der Progressionsspur', () => {
    const h = historyWithVerifiedLog();
    const e = exposures(h, 'dips@8-10')[0]!;
    expect(e.sets.map((s) => s.reps)).toEqual([8, 8, 8, 6]);
    expect(h.sets.filter((s) => s.type === 'drop')).toHaveLength(1);
  });
});

describe('Fall D – Dropsatz', () => {
  it('Dropsatz ist mit dem Hauptsatz verknüpft und hat eigene Belastung', () => {
    const h = historyWithVerifiedLog();
    const drop = h.sets.find((s) => s.type === 'drop')!;
    const parent = h.sets.find((s) => s.id === drop.parentSetId)!;
    expect(parent.load).toBe(20);
    expect(parent.reps).toBe(6);
    expect(drop.load).toBe(0);
    expect(drop.reps).toBe(8);
  });
  // Spracherkennung des Dropsatzes: tests/voice.test.ts
});

describe('Fall E – aussergewöhnlich guter Tag', () => {
  it('erster Satz klar zu leicht (7 Wdh., RIR 3) → genau eine kontrollierte Steigerung', () => {
    const d = decideNextSet(coachInput({ ex: 'bench_press', range: [3, 5], load: 75, reps: [7], rir: [3] }, [4, 4, 4, 4]));
    expect(d.reasonCodes).toContain('INTRA_INCREASE');
    expect(d.nextLoad).toBe(77.5);
    expect(d.intraIncreases).toBe(1);
  });
  it('zweiter Satz wieder zu leicht → keine weitere Eskalation', () => {
    const spec: SetSpec = { ex: 'bench_press', range: [3, 5], load: 77.5, reps: [7, 7], rir: [3, 3] };
    const d = decideNextSet(coachInput(spec, [4, 4, 4, 4], { intraIncreases: 1 }));
    expect(d.reasonCodes).toContain('INTRA_INCREASE_CAPPED');
    expect(d.nextLoad).toBe(77.5);
  });
  it('obere Grenze erreicht, RIR unbekannt → RIR wird nur dann erfragt', () => {
    const d = decideNextSet(coachInput({ ex: 'bench_press', range: [3, 5], load: 75, reps: [5] }, [4, 4, 4, 4]));
    expect(d.askRir).toBe(true);
    const d2 = decideNextSet(coachInput({ ex: 'bench_press', range: [3, 5], load: 75, reps: [4] }, [4, 4, 4, 4]));
    expect(d2.askRir).toBe(false);
  });
  it('zwischen Einheiten: deutlich über dem Bereich → neu kalibriert, max. +10 %', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [8, 8, 7, 7] }] });
    const t = nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM });
    expect(t.reasonCodes).toContain('PROG_RECALIBRATE_UP');
    expect(t.load!).toBeGreaterThan(75);
    expect(t.load!).toBeLessThanOrEqual(82.5);
  });
});

describe('Fall F – schlechter Tag', () => {
  it('erster Satz weit unter Ziel (75 kg × 2) → Gewicht für den nächsten Satz reduzieren', () => {
    const d = decideNextSet(coachInput({ ex: 'bench_press', range: [3, 5], load: 75, reps: [2] }, [4, 4, 4, 4]));
    expect(d.reasonCodes).toContain('BAD_DAY_REDUCE');
    expect(d.nextLoad!).toBeLessThan(75);
    expect(d.nextLoad!).toBeGreaterThanOrEqual(63.75);
    expect(d.nextTarget).toBe(3);
  });
  it('Tagesform 2/5 → konservativer Plan ohne Steigerung', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + 2 * DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: 'push_a', readiness: 2 });
    expect(plan.noIntraIncrease).toBe(true);
    expect(plan.exercises[0]!.targets.every((t) => t === 3)).toBe(true);
    expect(plan.decisions.some((d) => d.reasonCodes.includes('PLAN_READINESS_LOW'))).toBe(true);
  });
  it('zweimal in Folge unter dem Bereich → −5 %, nicht mehr', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 80, reps: [3, 2, 2, 2] }] });
    addSession(h, { at: T0 + 6 * DAY, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 80, reps: [3, 2, 2, 1] }] });
    const t = nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM });
    expect(t.reasonCodes).toContain('PROG_LOAD_DOWN_REPEATED_MISS');
    expect(t.load).toBe(75);
  });
});

describe('Fall G – Zeitmangel', () => {
  it('Templates: geschätzte Dauer dokumentiert (Push A volle Version)', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 90, mode: 'auto', templateId: 'push_a' });
    expect(plan.estimatedMinutes).toBeGreaterThan(40);
  });
  it('45 min: Plan passt in 45 min, Hauptübungen bleiben vollständig', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: 'push_a' });
    expect(plan.estimatedMinutes).toBeLessThanOrEqual(45);
    expect(plan.exercises[0]!.exerciseId).toBe('bench_press');
    expect(plan.exercises[0]!.sets).toBe(4);
  });
  it('10 min vor Beginn: keine schweren Sätze, stattdessen EMOM', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 10, mode: 'auto', templateId: 'push_a' });
    expect(plan.emom).not.toBeNull();
    expect(plan.exercises).toHaveLength(0);
    expect(plan.emom!.slots.every((s) => !getExercise(s.exerciseId).needsRampUp || getExercise(s.exerciseId).loadType !== 'external')).toBe(true);
    expect(plan.estimatedMinutes).toBeLessThanOrEqual(10);
  });
  it('mitten im Training "nur noch zehn Minuten": laufende Übung priorisiert, Rest gekürzt', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: 'push_a' });
    const r = replanRemaining(plan, 0, [2], 10);
    expect(r.plan.exercises[0]!.exerciseId).toBe('bench_press');
    expect(r.plan.exercises[0]!.sets).toBeGreaterThanOrEqual(3);
    const remainingMinutes = r.plan.estimatedMinutes;
    expect(remainingMinutes).toBeLessThanOrEqual(10.01);
  });
  it('Restzeit wird mit reduzierten Sätzen genutzt (Ganzkörper B, 20 min)', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 20, mode: 'auto', templateId: 'fb_b' });
    expect(plan.exercises.length).toBeGreaterThan(1);
    expect(plan.estimatedMinutes).toBeLessThanOrEqual(20);
  });
  it('alle Templates passen nach Anpassung in 45 min', () => {
    const h = historyWithVerifiedLog();
    for (const t of TEMPLATES.filter((x) => x.structure !== 'vacation')) {
      const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: t.id });
      expect(plan.estimatedMinutes, t.id).toBeLessThanOrEqual(45);
      expect(plan.exercises.some((e) => e.role === 'primary'), t.id).toBe(true);
    }
  });
});

describe('Fall H – Trainingsunterbrechung nach Bankdrücken und Dips', () => {
  it('Teiltraining zählt als Kernbelastung, Zyklus rückt vor, Belastung bleibt erfasst', () => {
    const h = historyWithVerifiedLog();
    const s = h.sessions[0]!;
    expect(s.status).toBe('partial');
    expect(s.coreCompleted).toBe(true);
    const c = chooseTemplate(h, 'ppl', T0 + DAY);
    expect(c.templateId).toBe('pull_a');
    const load = hardSetsByMuscle(h, T0 - DAY, T0 + DAY);
    expect(load.get('chest')).toBeGreaterThanOrEqual(8);
  });
  it('Abbruch vor Erreichen der Kernbelastung → Einheit bleibt fällig', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', status: 'partial', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [4] }] });
    const c = chooseTemplate(h, 'ppl', T0 + DAY);
    expect(c.templateId).toBe('push_a');
    expect(c.reasonCodes).toContain('CYCLE_REPEAT_INCOMPLETE');
  });
  it('Teilweise absolvierte Übung: Last halten, Ziele fortschreiben', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', status: 'partial', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [4, 4] }] });
    const t = nextTarget({ prescription: benchPr, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(75);
    expect(t.reasonCodes).toContain('PROG_PARTIAL_HOLD');
  });
});

describe('Fall I – ausgefallene Trainingstage', () => {
  it('3 Tage Pause: Zyklus und Lasten unverändert', () => {
    const h = historyWithVerifiedLog();
    const c = chooseTemplate(h, 'ppl', T0 + 4 * DAY);
    expect(c.templateId).toBe('pull_a');
    expect(c.reasonCodes).not.toContain('CYCLE_GAP_REENTRY');
    const plan = planSession({ now: T0 + 4 * DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: 'push_a' });
    expect(plan.exercises[0]!.load).toBe(75);
  });
  it('21 Tage Pause: Wiedereinstieg mit −10 %', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + 21 * DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: 'push_a' });
    expect(plan.exercises[0]!.load).toBe(67.5);
    expect(plan.decisions.some((d) => d.reasonCodes.includes('PLAN_REENTRY_AFTER_GAP'))).toBe(true);
  });
  it('vorgezogene Einheit wegen Ermüdung: übersprungene bleibt fällig', () => {
    const h = historyWithVerifiedLog();
    // Eigene Push-Einheit gestern ausserhalb des Zyklus (Custom) → Push nicht erneut
    addSession(h, { at: T0 + 3 * DAY, templateId: 'pull_a', specs: [{ ex: 'pullup', range: [3, 5], load: 7.5, reps: [5, 5, 4, 4] }] });
    addSession(h, { at: T0 + 4 * DAY, templateId: 'legs_a', specs: [{ ex: 'zercher_squat', range: [3, 5], load: 80, reps: [5, 5, 4, 4] }] });
    addSession(h, { at: T0 + 5 * DAY - 12 * 3_600_000, templateId: null, specs: [{ ex: 'dips', range: [6, 10], load: 0, reps: [10, 10, 10, 10, 10, 10, 10] }] });
    const c = chooseTemplate(h, 'ppl', T0 + 5 * DAY);
    expect(c.reasonCodes).toContain('CYCLE_SKIP_FATIGUED');
    expect(c.templateId).toBe('pull_b');
    // Nach Pull B ist Push B wieder fällig
    addSession(h, { at: T0 + 5 * DAY, templateId: 'pull_b', specs: [{ ex: 'pullup', range: [6, 10], load: 0, reps: [10, 9, 8, 8] }] });
    const c2 = chooseTemplate(h, 'ppl', T0 + 7 * DAY);
    expect(c2.templateId).toBe('push_b');
  });
});

describe('Fall J – EMOM-Leistungsabfall (5 × 10, 6 × 8)', () => {
  const plan: EmomPlan = { key: 'emom:60:dips', name: 'Dips EMOM', intervalSec: 60, slots: [{ exerciseId: 'dips', targetReps: 10, load: 0 }], rounds: 11, maxRounds: 15, reasonCodes: [], message: '' };
  const results: EmomRoundResult[] = Array.from({ length: 11 }, (_, i) => ({ interval: i, slotIndex: 0, exerciseId: 'dips', targetReps: 10, reps: i < 5 ? 10 : 8, load: 0, workSec: null, flags: [] }));
  it('98 Wiederholungen in 11 Minuten korrekt erfasst', () => {
    const s = summarizeEmom(results);
    expect(s.totalReps).toBe(98);
    expect(s.rounds).toBe(11);
  });
  it('Ermüdungsverlauf erkannt und nicht als 11 Arbeitssätze gezählt', () => {
    const s = summarizeEmom(results);
    expect(s.fatigueDrop).toBeGreaterThan(0.1);
    expect(s.hardSetEquivalents).toBe(4.4);
  });
  it('nächste EMOM: gleichmässiges Pacing 11 × 9 = 99 statt 10 → 8', () => {
    const next = evaluateEmom(plan, results);
    expect(next.slots[0]!.targetReps).toBe(9);
    expect(next.rounds).toBe(11);
    expect(next.reasonCodes).toContain('EMOM_EVEN_PACING');
  });
  it('Atmung limitiert statt Muskel → Ziel reduzieren bzw. Intervall verlängern', () => {
    const tl = results.map((r) => ({ ...r, flags: ['breathing_limited' as const] }));
    const next = evaluateEmom(plan, tl);
    expect(next.reasonCodes.some((c) => c === 'EMOM_REDUCE_TIME_LIMITED' || c === 'EMOM_SWITCH_LONGER_INTERVAL')).toBe(true);
    expect(next.slots[0]!.targetReps).toBeLessThan(9);
  });
});

describe('Fall K – fehlendes Equipment im Urlaub', () => {
  it('ohne Langhantel: Ersatzübungen mit eigener Progressionsspur', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: VACATION, minutes: 45, mode: 'regular', templateId: 'push_a' });
    const first = plan.exercises[0]!;
    expect(first.exerciseId).toBe('pushup_deficit');
    expect(first.trackKey).toBe('pushup_deficit@8-15');
    expect(first.substituted).toBe(true);
    expect(plan.exercises.every((e) => getExercise(e.exerciseId).requires.every((r) => VACATION.items.includes(r)))).toBe(true);
  });
  it('Vacation-Modus: Brust gestern stark belastet → Beineinheit vorgezogen', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: VACATION, minutes: 30, mode: 'vacation' });
    expect(plan.templateId).toBe('vac_lower');
    expect(plan.decisions.some((d) => d.reasonCodes.includes('CYCLE_SKIP_FATIGUED'))).toBe(true);
  });
  it('Vacation-Modus nutzt nur bestätigtes Equipment', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + 3 * DAY, history: h, profile: PROFILE, equipment: VACATION, minutes: 30, mode: 'vacation' });
    expect(plan.templateId).toBe('vac_upper');
    for (const e of plan.exercises) expect(getExercise(e.exerciseId).requires.every((r) => VACATION.items.includes(r)), e.exerciseId).toBe(true);
  });
  it('Urlaub ganz ohne Equipment: Zugübung bleibt erhalten, keine Übung doppelt', () => {
    const h = historyWithVerifiedLog();
    const none = { ...VACATION, items: [] };
    for (const d of [3, 4]) {
      const plan = planSession({ now: T0 + d * DAY, history: h, profile: PROFILE, equipment: none, minutes: 45, mode: 'vacation' });
      const ids = plan.exercises.map((e) => e.exerciseId);
      expect(new Set(ids).size, ids.join()).toBe(ids.length);
      expect(plan.exercises.every((e) => getExercise(e.exerciseId).requires.length === 0)).toBe(true);
      if (plan.templateId === 'vac_upper') {
        expect(plan.exercises.some((e) => getExercise(e.exerciseId).pattern === 'horizontal_pull'), ids.join()).toBe(true);
        expect(ids).toContain('prone_ytw');
      }
    }
    // auch die 10-Minuten-EMOM hat ohne Equipment eine Zugübung
    const q = planSession({ now: T0 + 3 * DAY, history: h, profile: PROFILE, equipment: none, minutes: 10, mode: 'auto', templateId: 'pull_a' });
    expect(q.emom!.slots.length).toBeGreaterThan(0);
    expect(q.emom!.slots.every((s) => getExercise(s.exerciseId).requires.length === 0)).toBe(true);
  });
  it('Körpergewichtsübung am oberen Ende → schwerere Variante vorschlagen (bestätigungspflichtig)', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'vac_upper', specs: [{ ex: 'pike_pushup_elevated', range: [6, 12], load: 0, reps: [12, 12, 12] }] });
    const pr = TEMPLATE_BY_ID.get('vac_upper')!.exercises[2]!;
    const t = nextTarget({ prescription: pr, history: h, equipment: VACATION });
    expect(t.suggestVariant).toBe('handstand_pushup_wall');
    expect(t.reasonCodes).toContain('PROG_VARIANT_UP');
  });
  it('Klimmzüge ohne Dipgürtel: keine Laststeigerung möglich → Wiederholungen erweitern', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'vac_upper', specs: [{ ex: 'pullup', range: [5, 10], load: 0, reps: [10, 10, 10, 10] }] });
    const pr = TEMPLATE_BY_ID.get('vac_upper')!.exercises[0]!;
    const t = nextTarget({ prescription: pr, history: h, equipment: VACATION });
    expect(t.reasonCodes).toContain('PROG_NO_LOAD_STEP_EXTEND_REPS');
    expect(t.load).toBe(0);
    expect(Math.max(...t.targets)).toBeGreaterThan(10);
  });
});

describe('Fall N – Schulterbeschwerden bei Dips', () => {
  it('Satz mit Schmerz → Übung stoppen, keine weitere Belastung', () => {
    const d = decideNextSet(coachInput({ ex: 'dips', range: [8, 10], load: 20, reps: [8, 5], flags: [[], ['pain']] }, [8, 8, 8, 8]));
    expect(d.action).toBe('stop_exercise_safety');
    expect(d.nextLoad).toBeNull();
    expect(d.reasonCodes).toContain('SAFETY_PAIN_STOP');
  });
  it('Schmerz heute → keine Steigerung in anderen Übungen', () => {
    const d = decideNextSet(coachInput({ ex: 'bench_press', range: [3, 5], load: 75, reps: [8], rir: [4] }, [4, 4, 4, 4], { painToday: true }));
    expect(d.reasonCodes).not.toContain('INTRA_INCREASE');
  });
  it('nächste Einheit: keine Steigerung nach Beschwerden', () => {
    const h = emptyHistory();
    addSession(h, { at: T0, templateId: 'push_a', specs: [{ ex: 'dips', range: [8, 10], load: 20, reps: [10, 10, 10, 10], flags: [[], [], [], ['pain']] }] });
    const t = nextTarget({ prescription: dipsPr, history: h, equipment: HOME_GYM });
    expect(t.load).toBe(20);
    expect(t.reasonCodes).toContain('PROG_PAIN_HOLD');
  });
  it('Schwindel → Einheit beenden', () => {
    const d = decideNextSet(coachInput({ ex: 'dips', range: [8, 10], load: 20, reps: [8], flags: [['symptom']] }, [8, 8, 8, 8]));
    expect(d.action).toBe('end_session_safety');
  });
});

describe('Fall O – wiederholte Stagnation', () => {
  it('4+ vergleichbare Einheiten ohne Fortschritt → begründete Prüfung, kein automatischer Wechsel', () => {
    const h = emptyHistory();
    h.bodyweightKg = 82;
    for (let i = 0; i < 5; i++) addSession(h, { at: T0 + i * 6 * DAY, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [4, 4, 4, 4], rest: 180 }] });
    const f = analyzeStrategy(h, PROFILE, T0 + 30 * DAY);
    const plateau = f.find((x) => x.trackKey === 'bench_press@3-5');
    expect(plateau).toBeDefined();
    expect(plateau!.reasonCodes).toContain('STRAT_PLATEAU_REVIEW');
    expect(plateau!.reasonCodes).toContain('STRAT_REP_RANGE_BLOCK');
    expect(plateau!.requiresConfirmation).toBe(true);
  });
  it('Plateau mit zu kurzen Pausen → zuerst Pausen einhalten', () => {
    const h = emptyHistory();
    for (let i = 0; i < 5; i++) addSession(h, { at: T0 + i * 6 * DAY, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: [4, 4, 4, 4], rest: 100 }] });
    const f = analyzeStrategy(h, PROFILE, T0 + 30 * DAY);
    expect(f.find((x) => x.trackKey === 'bench_press@3-5')!.reasonCodes).toContain('STRAT_REST_TOO_SHORT');
  });
  it('Fortschritt → kein Plateau', () => {
    const h = emptyHistory();
    const reps = [[3, 3, 3, 3], [4, 3, 3, 3], [4, 4, 3, 3], [4, 4, 4, 3], [4, 4, 4, 4]];
    reps.forEach((r, i) => addSession(h, { at: T0 + i * 6 * DAY, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75, reps: r }] }));
    const f = analyzeStrategy(h, PROFILE, T0 + 30 * DAY);
    expect(f.find((x) => x.trackKey === 'bench_press@3-5')).toBeUndefined();
  });
  it('2–3 Einheiten pro Woche über 3 Wochen → Ganzkörper vorschlagen', () => {
    const h = emptyHistory();
    for (let i = 0; i < 7; i++) addSession(h, { at: T0 + i * 3 * DAY, templateId: 'push_a', specs: [{ ex: 'bench_press', range: [3, 5], load: 75 + i * 2.5, reps: [4, 4, 4, 4] }] });
    const f = analyzeStrategy(h, PROFILE, T0 + 22 * DAY);
    expect(f.some((x) => x.reasonCodes.includes('STRAT_SWITCH_FULLBODY'))).toBe(true);
  });
});

describe('Nachvollziehbarkeit', () => {
  it('jede Planentscheidung trägt Begründungscodes und Text', () => {
    const h = historyWithVerifiedLog();
    for (const m of [10, 20, 30, 45]) {
      const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: m, mode: 'auto' });
      for (const d of plan.decisions) {
        expect(d.reasonCodes.length).toBeGreaterThan(0);
        expect(d.message.length).toBeGreaterThan(0);
      }
      for (const e of plan.exercises) expect(e.target.reasonCodes.length).toBeGreaterThan(0);
    }
  });
  it('Tagesziel nach dem verifizierten Log', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto', templateId: 'push_a' });
    expect(plan.dayGoal).toContain('Bankdrücken: 75 kg × 4/4/4/4');
    expect(plan.dayGoal).toContain('Dips: +20 kg × 8/8/8/8');
  });
  it('Planung dauert < 250 ms', () => {
    const h = historyWithVerifiedLog();
    const t = performance.now();
    for (let i = 0; i < 20; i++) planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 45, mode: 'auto' });
    expect((performance.now() - t) / 20).toBeLessThan(250);
  });
  it('Dauer-Schätzung reagiert auf Supersätze', () => {
    const h = historyWithVerifiedLog();
    const plan = planSession({ now: T0 + DAY, history: h, profile: PROFILE, equipment: HOME_GYM, minutes: 90, mode: 'auto', templateId: 'push_a' });
    const plain = estimateMinutes(plan.exercises);
    const ss = estimateMinutes(plan.exercises.map((e) => ({ ...e, superset: e.pairGroup != null })));
    expect(ss).toBeLessThan(plain);
  });
});
