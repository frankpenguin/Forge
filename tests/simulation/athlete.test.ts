/**
 * Phase 1 – Coaching-Simulation über 40 synthetische Trainingsverläufe à 12 Wochen.
 * Ein Athletenmodell (Epley-Kapazität + Tagesform + Satzermüdung) trainiert mit der Engine.
 * Geprüft werden Invarianten, die ein guter Coach nie verletzen würde.
 */
import { describe, expect, it } from 'vitest';
import { planSession, type PlannedExercise } from '../../src/engine/planner';
import { decideNextSet } from '../../src/engine/setCoach';
import { analyzeStrategy } from '../../src/engine/strategy';
import { emptyHistory, exposures, type History } from '../../src/engine/history';
import { coreCompleted } from '../../src/engine/cycle';
import { getExercise, TEMPLATES } from '../../src/engine/library';
import { nextTarget } from '../../src/engine/progression';
import { loadOptions, totalLoad, snap } from '../../src/engine/units';
import type { SessionRecord, SetRecord } from '../../src/engine/types';
import { DAY, HOME_GYM, PROFILE, T0 } from '../helpers';
import { writeFileSync, mkdirSync } from 'node:fs';

// ---------- deterministischer Zufall ----------
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-9))) * Math.cos(2 * Math.PI * r());

// ---------- Athletenmodell ----------
const BW = 82;
/** Kapazität: e1RM in kg Gesamtlast bzw. maximale Wiederholungen/Sekunden bei Körpergewicht */
const START: Record<string, number> = {
  bench_press: 87.5, dips: 124, pullup: 99.6, chinup: 102, zercher_squat: 93, deadlift: 126, rdl: 90, barbell_row: 80, overhead_press: 55,
  lateral_raise: 30, overhead_triceps_ext: 40, biceps_curl: 38, hammer_curl: 40, reverse_lunge: 45, bulgarian_split_squat: 40, face_pull: 45, farmer_walk: 70,
  // Körpergewicht: max. Wdh./Sekunden
  pike_pushup_elevated: 13, australian_pullup: 18, australian_pullup_fe: 14, diamond_pushup: 22, calf_raise: 24, jump_rope: 120, pushup_deficit: 20, handstand_pushup_wall: 6,
};

interface Scenario {
  id: string;
  growthPerWeek: number;
  noise: number;
  trainProb: number;
  abortProb: number;
  painProb: number;
  rirReportProb: number;
  seed: number;
}

interface Violation {
  scenario: string;
  rule: string;
  detail: string;
}

function capacity(ex: string, week: number, sc: Scenario, readiness: number, fatigue: number): number {
  const base = START[ex] ?? 60;
  return base * (1 + sc.growthPerWeek * week) * readiness * (1 - fatigue);
}

/** Wiederholungen, die der Athlet bei Last X schafft (bis Versagen). */
function maxRepsAt(exId: string, load: number | null, cap: number): number {
  const ex = getExercise(exId);
  if (ex.loadType === 'bodyweight') return cap;
  const t = totalLoad(ex, load ?? 0, BW) ?? (load ?? 0) * (ex.loadType === 'perHand' ? 2 : 1);
  if (t <= 0) return 30;
  return Math.max(0, 30 * (cap / t - 1) + 1);
}

function runScenario(sc: Scenario): { violations: Violation[]; startEnd: Record<string, [number | null, number | null]>; inRange: number; total: number; findings: string[]; maxPlanMs: number; sessions: number } {
  const r = rng(sc.seed);
  const h: History = emptyHistory();
  h.bodyweightKg = BW;
  const v: Violation[] = [];
  const add = (rule: string, detail: string) => v.push({ scenario: sc.id, rule, detail });
  let seq = 0;
  let inRange = 0;
  let total = 0;
  let maxPlanMs = 0;
  const minutesChoices = [45, 45, 45, 45, 30, 30, 20, 10];

  for (let day = 1; day <= 84; day++) {
    if (r() > sc.trainProb) continue;
    const now = T0 + day * DAY;
    const week = day / 7;
    const minutes = minutesChoices[Math.floor(r() * minutesChoices.length)]!;
    const readiness = 1 + gauss(r) * sc.noise;
    const t0 = performance.now();
    const plan = planSession({ now, history: h, profile: PROFILE, equipment: HOME_GYM, minutes, mode: 'auto' });
    maxPlanMs = Math.max(maxPlanMs, performance.now() - t0);
    if (!plan.emom && plan.estimatedMinutes > minutes + 0.5) add('I8 Plan passt in Zeit', `${plan.name} ${plan.estimatedMinutes} > ${minutes}`);
    for (const d of plan.decisions) if (!d.reasonCodes.length || !d.message) add('I1 Begründung', 'Planentscheidung ohne Code');
    const sessionId = `s${day}`;
    const sets: SetRecord[] = [];
    if (plan.emom) {
      // EMOM: nur dokumentieren, Progression separat getestet
      for (let i = 0; i < plan.emom.rounds * plan.emom.slots.length; i++) {
        const slot = plan.emom.slots[i % plan.emom.slots.length]!;
        if (slot.rest) continue;
        sets.push(mkSet(sessionId, slot.exerciseId, `emom:${slot.exerciseId}`, 0, i, 'emom', slot.load, slot.targetReps, slot.targetReps, null, now + i * 60_000, []));
      }
    } else {
      let painToday = false;
      const aborted = r() < sc.abortProb;
      plan.exercises.forEach((pe: PlannedExercise, ei: number) => {
        if (aborted && ei >= 2) return;
        const ex = getExercise(pe.exerciseId);
        let load = pe.load;
        if (load == null && ex.loadType !== 'bodyweight') {
          // Startgewicht im ersten Satz bestimmen: Ziel bei RIR 2
          const cap = capacity(pe.exerciseId, week, sc, 1, 0);
          const tgt = (pe.targets[0] ?? pe.repMin) + 2;
          const totalTarget = cap / (1 + (tgt - 1) / 30);
          const raw = ex.loadType === 'perHand' ? totalTarget / 2 : ex.loadType === 'added' ? totalTarget - BW * ex.bodyweightFactor : totalTarget;
          load = snap(Math.max(0, raw), loadOptions(ex, HOME_GYM), 'down', ex.incrementKg || 2.5);
        }
        let targets = [...pe.targets];
        let intra = 0;
        let restExtended = false;
        const done: SetRecord[] = [];
        let fatigue = 0;
        for (let si = 0; si < targets.length; si++) {
          const cap = capacity(pe.exerciseId, week, sc, readiness, fatigue);
          const mr = ex.loadType === 'bodyweight' ? cap : maxRepsAt(pe.exerciseId, load, cap);
          const target = targets[si] ?? pe.repMin;
          // Athlet stoppt mit ca. 1 Wdh. Reserve, macht bei viel Reserve bis zu 2 mehr als das Ziel
          let reps = Math.floor(mr - 1);
          if (reps > target) reps = Math.min(reps, ex.measure === 'seconds' ? target : target + (mr - target > 5 ? 2 : 0));
          reps = Math.max(0, reps);
          const rirTrue = Math.max(0, Math.floor(mr - reps));
          const rir = r() < sc.rirReportProb ? Math.min(rirTrue, 5) : null;
          const pain = r() < sc.painProb;
          const set = mkSet(sessionId, pe.exerciseId, pe.trackKey, ei, si, 'work', load, target, reps, rir, now + (ei * 15 + si * 3) * 60_000, pain ? ['pain'] : []);
          if (ex.measure === 'seconds') {
            set.seconds = reps;
            set.reps = null;
          }
          done.push(set);
          sets.push(set);
          total++;
          if (reps >= pe.repMin && reps <= pe.repMax + 1) inRange++;
          fatigue += ex.category === 'compound' ? 0.03 : 0.02;
          const d = decideNextSet({
            exercise: ex, repMin: pe.repMin, repMax: pe.repMax, targets, plannedLoad: load, baseRestSec: pe.restSec, setsDone: done,
            loadOptions: loadOptions(ex, HOME_GYM), bodyweightKg: BW, mode: plan.noIntraIncrease ? 'recovery' : plan.mode, intraIncreases: intra, restExtended, painToday,
          });
          if (!d.reasonCodes.length || !d.message) add('I1 Begründung', `Satzentscheidung ohne Code ${pe.exerciseId}`);
          if (d.intraIncreases > 1) add('I4 max. 1 Steigerung', `${pe.exerciseId} ${d.intraIncreases}`);
          if ((painToday || pain) && d.nextLoad != null && load != null && d.nextLoad > load) add('I3 keine Steigerung nach Schmerz', `${pe.exerciseId} ${load}→${d.nextLoad}`);
          if (d.nextLoad != null && load != null && load > 0) {
            const tb = totalLoad(ex, load, BW) ?? load;
            const tn = totalLoad(ex, d.nextLoad, BW) ?? d.nextLoad;
            if (tn > tb * 1.1 + 0.01) add('I2 Sprung innerhalb Einheit ≤ 10 %', `${pe.exerciseId} ${load}→${d.nextLoad}`);
          }
          if (pain) painToday = true;
          if (d.action !== 'next_set') break;
          // Wiederholte Fehlschläge: 0 Wdh. zweimal in Folge bei gleicher Last
          if (reps === 0 && done.length >= 2 && done[done.length - 2]!.reps === 0 && d.nextLoad === load) add('I9 Reaktion auf Versagen', `${pe.exerciseId} ${load}`);
          load = d.nextLoad ?? load;
          targets = d.targets;
          intra = d.intraIncreases;
          restExtended = d.restExtended;
          if (d.restSec > pe.restSec) fatigue = Math.max(0, fatigue - 0.015);
        }
      });
    }
    const session: SessionRecord = {
      id: sessionId, startedAt: now, endedAt: now + minutes * 60_000, templateId: plan.templateId, mode: plan.mode, equipmentProfileId: 'home', plannedMinutes: minutes,
      dayGoal: plan.dayGoal, status: 'completed', readiness: null, coreCompleted: false,
      planned: plan.exercises.map((e) => ({ exerciseId: e.exerciseId, trackKey: e.trackKey, role: e.role, sets: e.sets, targets: e.targets, load: e.load })),
    };
    session.coreCompleted = plan.emom ? false : coreCompleted(session, sets);
    if (!session.coreCompleted && !plan.emom) session.status = 'partial';
    h.sessions.push(session);
    h.sets.push(...sets);

    // I2/I3 zwischen Einheiten
    for (const pe of plan.exercises) {
      const exps = exposures(h, pe.trackKey);
      if (exps.length < 2) continue;
      const [cur, prev] = [exps[0]!, exps[1]!];
      if (cur.sessionId !== sessionId) continue;
      const ex = getExercise(pe.exerciseId);
      if (prev.workLoad != null && cur.workLoad != null && prev.workLoad > 0) {
        const tp = totalLoad(ex, prev.workLoad, BW) ?? prev.workLoad;
        const tc = totalLoad(ex, pe.load ?? cur.workLoad, BW) ?? cur.workLoad;
        const opts = loadOptions(ex, HOME_GYM);
        const smallestStep = opts ? opts.find((o) => o > prev.workLoad! + 1e-9) : null;
        const isSmallest = smallestStep != null && pe.load === smallestStep;
        if (tc > tp * 1.1 + 0.01 && !isSmallest) add('I2 Sprung zwischen Einheiten ≤ 10 % (ausser kleinster verfügbarer Schritt)', `${pe.trackKey} ${prev.workLoad}→${pe.load}`);
        if (prev.hadPain && pe.load != null && pe.load > prev.workLoad) add('I3 keine Steigerung nach Schmerz', `${pe.trackKey} ${prev.workLoad}→${pe.load}`);
      }
    }
    function mkSet(sid: string, exId: string, tk: string, ei: number, si: number, type: SetRecord['type'], load: number | null, target: number, reps: number, rir: number | null, ts: number, flags: SetRecord['flags']): SetRecord {
      return { id: `${sc.id}-${++seq}`, sessionId: sid, exerciseId: exId, trackKey: tk, exerciseIndex: ei, setNumber: si + 1, type, loadType: getExercise(exId).loadType, targetLoad: load, load, bodyweightKg: BW, targetReps: target, reps, seconds: null, rir, restBeforeSec: null, parentSetId: null, emomRound: type === 'emom' ? si : null, emomWorkSec: null, timestamp: ts, source: 'engine', quality: 'measured', flags };
    }
  }

  const keyTracks = ['bench_press@3-5', 'dips@8-10', 'pullup@3-5', 'zercher_squat@3-5', 'deadlift@3-5'];
  const startEnd: Record<string, [number | null, number | null]> = {};
  for (const tk of keyTracks) {
    const e = exposures(h, tk).filter((x) => x.source === 'history');
    // Ende = nächste geplante Last (berücksichtigt eine soeben fällige Steigerung)
    const pr = TEMPLATES.flatMap((t) => t.exercises).find((p) => `${p.exerciseId}@${p.repMin}-${p.repMax}` === tk);
    const next = pr && e.length ? nextTarget({ prescription: pr, history: h, equipment: HOME_GYM }).load : null;
    startEnd[tk] = [e[e.length - 1]?.workLoad ?? null, next ?? e[0]?.workLoad ?? null];
  }
  if (process.env.DEBUG_SC === sc.id) {
    for (const e of exposures(h, 'bench_press@3-5').reverse()) process.stdout.write(`DBG ${new Date(e.date).toISOString().slice(0, 10)} ${e.workLoad} ${e.allWorkSets.map((x) => `${x.load}x${x.reps}${x.rir != null ? '@' + x.rir : ''}${x.flags.length ? '!' + x.flags.join(',') : ''}`).join(' ')} planned=${e.plannedSets}\n`);
  }
  const ids = new Set(h.sets.map((s) => s.id));
  if (ids.size !== h.sets.length) add('I10 keine Duplikate', 'doppelte Satz-IDs');
  const findings = analyzeStrategy(h, PROFILE, T0 + 85 * DAY).map((f) => f.reasonCodes.join('+') + (f.trackKey ? `(${f.trackKey})` : ''));
  return { violations: v, startEnd, inRange, total, findings, maxPlanMs, sessions: h.sessions.length };
}

// ---------- Szenarien ----------
const SCENARIOS: Scenario[] = [];
const growths = [-0.005, 0, 0.004, 0.008, 0.015];
const noises = [0.02, 0.05];
const adherence = [0.75, 0.38];
let seed = 1;
for (const g of growths) for (const n of noises) for (const a of adherence) for (const pain of [0, 0.004]) {
  SCENARIOS.push({ id: `g${g}_n${n}_a${a}_p${pain}`, growthPerWeek: g, noise: n, trainProb: a, abortProb: 0.06, painProb: pain, rirReportProb: 0.5, seed: seed++ * 7919 });
}

describe('Simulation: 40 Trainingsverläufe à 12 Wochen', () => {
  const results = SCENARIOS.map((sc) => ({ sc, res: runScenario(sc) }));

  it('es sind 40 Szenarien', () => expect(SCENARIOS).toHaveLength(40));

  it('keine Verletzung der Sicherheits- und Nachvollziehbarkeitsregeln (I1–I4, I8–I10)', () => {
    const all = results.flatMap((x) => x.res.violations);
    expect(all.slice(0, 10)).toEqual([]);
  });

  it('bei echter Kraftzunahme steigen die Arbeitsgewichte (I5: nie Netto-Rückgang, in ≥ 75 % echte Steigerung)', () => {
    const growth = results.filter((x) => x.sc.growthPerWeek >= 0.008 && x.sc.trainProb > 0.5);
    let up = 0;
    for (const { sc, res } of growth) {
      const [s, e] = res.startEnd['bench_press@3-5']!;
      expect(e!, sc.id).toBeGreaterThanOrEqual(s!);
      if (e! > s!) up++;
    }
    expect(up / growth.length).toBeGreaterThanOrEqual(0.75);
  });

  it('ohne Kraftzunahme kein Davonlaufen: Endlast ≤ physische Kapazität für die Untergrenze (I6)', () => {
    for (const { sc, res } of results.filter((x) => x.sc.growthPerWeek === 0)) {
      for (const [tk, [s, e]] of Object.entries(res.startEnd)) {
        if (s == null || e == null) continue;
        const [id, range] = tk.split('@');
        const repMin = Number(range!.split('-')[0]);
        const ex = getExercise(id!);
        const capLoad = START[id!]! / (1 + (repMin - 1) / 30);
        const te = totalLoad(ex, e, BW)!;
        expect(te, `${sc.id} ${tk} ${s}→${e} (Kapazität ${capLoad.toFixed(1)})`).toBeLessThanOrEqual(capLoad);
      }
    }
  });

  it('bei Leistungsabbau keine Netto-Steigerung (I7)', () => {
    for (const { sc, res } of results.filter((x) => x.sc.growthPerWeek < 0)) {
      const [s, e] = res.startEnd['bench_press@3-5']!;
      expect(e!, sc.id).toBeLessThanOrEqual(s!);
    }
  });

  it('mindestens 70 % der Arbeitssätze landen im Zielbereich (I11)', () => {
    const inR = results.reduce((a, x) => a + x.res.inRange, 0);
    const tot = results.reduce((a, x) => a + x.res.total, 0);
    expect(inR / tot).toBeGreaterThan(0.7);
  });

  it('Planung jeweils < 250 ms', () => {
    for (const { res } of results) expect(res.maxPlanMs).toBeLessThan(250);
  });

  it('Protokoll schreiben', () => {
    mkdirSync('docs/generated', { recursive: true });
    const lines = ['| Szenario | Einheiten | Bank 3–5 Start→Ende | Dips 8–10 | Klimmzug 3–5 | Zercher 3–5 | KH 3–5 | im Zielbereich | Strategie-Hinweise | Verletzungen |', '|---|---|---|---|---|---|---|---|---|---|'];
    for (const { sc, res } of results) {
      const f = (tk: string) => {
        const [s, e] = res.startEnd[tk]!;
        return s == null ? '–' : `${s}→${e}`;
      };
      lines.push(`| ${sc.id} | ${res.sessions} | ${f('bench_press@3-5')} | ${f('dips@8-10')} | ${f('pullup@3-5')} | ${f('zercher_squat@3-5')} | ${f('deadlift@3-5')} | ${Math.round((res.inRange / Math.max(1, res.total)) * 100)} % | ${[...new Set(res.findings)].join(', ') || '–'} | ${res.violations.length} |`);
    }
    writeFileSync('docs/generated/simulation.md', `# Simulationsprotokoll (automatisch erzeugt)\n\nSzenario-Schlüssel: g = Kraftzuwachs pro Woche, n = Tagesform-Streuung, a = Trainingswahrscheinlichkeit pro Tag, p = Beschwerdewahrscheinlichkeit pro Satz.\n\n${lines.join('\n')}\n`);
  });
});
