/**
 * EMOM Engine – Every Minute on the Minute (auch E90s, E2MOM).
 *
 * Entscheidungstabelle EMOM (PRD §8.6)
 * Während der Einheit (pro Runde):
 *  ER1 Flag symptom/pain                         → EMOM beenden                       EMOM_STOP_BREATHING / SAFETY
 *  ER2 Atmung limitiert in 2 Runden in Folge     → Ziel −1 für restliche Runden;
 *      bereits reduziert                          → EMOM beenden empfehlen             EMOM_STOP_BREATHING
 *  ER3 Ziel 2× in Folge verfehlt (gleiche Übung) → Ziel −1 für restliche Runden       EMOM_REDUCE_TIME_LIMITED
 *  ER4 Arbeitszeit > 45 s bei 60-s-Intervall     → Hinweis, nächste Runde Ziel −1     EMOM_REDUCE_TIME_LIMITED
 * Nach der Einheit (Progression für die nächste gleiche EMOM):
 *  EP1 Zeitlimitiert (Median Arbeitszeit > 40 s/60 s oder Atmung ≥ 2 Runden)
 *      → Ziel −1; ist Ziel schon ≤ 60 % des Startwerts → längeres Intervall      EMOM_REDUCE_TIME_LIMITED / EMOM_SWITCH_LONGER_INTERVAL
 *  EP2 Alle Runden erreicht → +1 Wdh. (bis Obergrenze), dann +1 Runde (bis max), dann Last  EMOM_ALL_HIT_*
 *  EP3 ≥ 50 % der Runden erreicht oder Schnitt ≥ 85 % des Ziels → gleichmässiges Pacing:
 *      Ziel = aufgerundeter Schnitt (nie über altem Ziel)                          EMOM_EVEN_PACING
 *  EP4 sonst → Ziel = abgerundeter Schnitt                                          EMOM_HOLD
 * EMOM-Runden zählen nicht als Arbeitssätze: je Runde 0,4 harte Satzäquivalente.
 */
import type { ReasonCode, SetRecord } from './types';
import { getExercise } from './library';

export interface EmomSlot {
  exerciseId: string;
  targetReps: number;
  load: number | null;
  /** Pausenminute */
  rest?: boolean;
}

export interface EmomPlan {
  key: string;
  name: string;
  intervalSec: number;
  slots: EmomSlot[];
  rounds: number;
  maxRounds: number;
  reasonCodes: ReasonCode[];
  message: string;
}

export interface EmomRoundResult {
  /** Index der Runde über alle Intervalle (0-basiert) */
  interval: number;
  slotIndex: number;
  exerciseId: string;
  targetReps: number;
  reps: number;
  load: number | null;
  workSec: number | null;
  flags: SetRecord['flags'];
}

export const EMOM_HARD_SET_EQUIVALENT = 0.4;
const REP_CAP = 20;

/** Startwerte ohne Historie (konservativ, ca. 50–60 % der Satzleistung). */
const DEFAULT_REPS: Record<string, number> = {
  dips: 8,
  pike_pushup_elevated: 6,
  pike_pushup: 8,
  pullup: 4,
  chinup: 5,
  australian_pullup: 10,
  australian_pullup_fe: 8,
  ring_row: 8,
  pushup: 12,
  pushup_deficit: 10,
  ring_pushup: 8,
  diamond_pushup: 10,
  zercher_squat: 8,
  goblet_squat: 10,
  rdl: 8,
  db_rdl: 10,
  reverse_lunge: 6,
  reverse_lunge_bw: 8,
  walking_lunge: 6,
  bulgarian_split_squat_bw: 6,
  ring_dips: 6,
  band_row: 15,
};

export const emomKey = (slots: EmomSlot[], intervalSec: number): string =>
  `emom:${intervalSec}:${slots.map((s) => (s.rest ? 'rest' : s.exerciseId)).join('+')}`;

/** Vorlagen aus dem Handoff (§11). */
export const EMOM_PRESETS: Record<string, { name: string; slots: EmomSlot[]; rounds: number; maxRounds: number }> = {
  push: { name: 'Push EMOM', slots: [{ exerciseId: 'dips', targetReps: 8, load: 0 }, { exerciseId: 'pike_pushup_elevated', targetReps: 6, load: 0 }], rounds: 5, maxRounds: 10 },
  pull: { name: 'Pull EMOM', slots: [{ exerciseId: 'pullup', targetReps: 4, load: 0 }, { exerciseId: 'australian_pullup', targetReps: 10, load: 0 }], rounds: 5, maxRounds: 10 },
  legs: {
    name: 'Legs EMOM',
    slots: [
      { exerciseId: 'zercher_squat', targetReps: 8, load: null },
      { exerciseId: 'rdl', targetReps: 8, load: null },
      { exerciseId: 'reverse_lunge_bw', targetReps: 6, load: 0 },
      { exerciseId: 'rest', targetReps: 0, load: null, rest: true },
    ],
    rounds: 3,
    maxRounds: 5,
  },
  dips_single: { name: 'Dips EMOM', slots: [{ exerciseId: 'dips', targetReps: 10, load: 0 }], rounds: 11, maxRounds: 15 },
};

export function defaultEmomReps(exerciseId: string): number {
  return DEFAULT_REPS[exerciseId] ?? 8;
}

/**
 * Plant eine EMOM für die verfügbare Zeit. `previous` = Ergebnisse der letzten EMOM mit gleichem Schlüssel.
 */
export function planEmom(
  base: { name: string; slots: EmomSlot[]; rounds: number; maxRounds: number },
  minutes: number,
  intervalSec: number,
  previous: { plan: EmomPlan; results: EmomRoundResult[] } | null,
): EmomPlan {
  const slotsPerRound = base.slots.length;
  const roundMinutes = (slotsPerRound * intervalSec) / 60;
  const fitRounds = Math.max(1, Math.floor(minutes / roundMinutes));
  if (!previous) {
    const slots = base.slots.map((s) => (s.rest ? s : { ...s, targetReps: s.targetReps || defaultEmomReps(s.exerciseId) }));
    const rounds = Math.min(fitRounds, base.maxRounds, Math.max(base.rounds, 1));
    return {
      key: emomKey(slots, intervalSec),
      name: base.name,
      intervalSec,
      slots,
      rounds: Math.min(rounds, fitRounds),
      maxRounds: base.maxRounds,
      reasonCodes: ['EMOM_HOLD'],
      message: 'Erste Ausführung: Startwerte bewusst moderat.',
    };
  }
  const next = evaluateEmom(previous.plan, previous.results);
  return { ...next, rounds: Math.min(next.rounds, fitRounds) };
}

/** Progression nach einer abgeschlossenen EMOM. */
export function evaluateEmom(plan: EmomPlan, results: EmomRoundResult[]): EmomPlan {
  const codes: ReasonCode[] = [];
  const msgs: string[] = [];
  let interval = plan.intervalSec;
  let rounds = plan.rounds;
  const slots = plan.slots.map((s) => ({ ...s }));
  const work = results.map((r) => r.workSec).filter((x): x is number => x != null).sort((a, b) => a - b);
  const medianWork = work.length ? work[Math.floor(work.length / 2)]! : null;
  const breathing = results.filter((r) => r.flags.includes('breathing_limited')).length;
  const timeLimited = (medianWork != null && medianWork > interval * (40 / 60)) || breathing >= 2;

  let allHit = true;
  for (let si = 0; si < slots.length; si++) {
    const slot = slots[si]!;
    if (slot.rest) continue;
    const rs = results.filter((r) => r.slotIndex === si);
    if (rs.length === 0) {
      allHit = false;
      continue;
    }
    const hits = rs.filter((r) => r.reps >= r.targetReps).length;
    const hitRate = hits / rs.length;
    const total = rs.reduce((a, r) => a + r.reps, 0);
    const mean = total / rs.length;
    const name = getExercise(slot.exerciseId).name;
    const startTarget = Math.max(...rs.map((r) => r.targetReps));
    if (timeLimited) {
      allHit = false;
      if (slot.targetReps - 1 < Math.ceil(startTarget * 0.6) && interval < 120) {
        interval = interval === 60 ? 90 : 120;
        if (!codes.includes('EMOM_SWITCH_LONGER_INTERVAL')) codes.push('EMOM_SWITCH_LONGER_INTERVAL');
        msgs.push(`${name}: Atmung/Zeit limitiert, Intervall auf ${interval} s verlängern.`);
      } else {
        slot.targetReps = Math.max(1, Math.min(slot.targetReps, Math.floor(mean)) - 1);
        if (!codes.includes('EMOM_REDUCE_TIME_LIMITED')) codes.push('EMOM_REDUCE_TIME_LIMITED');
        msgs.push(`${name}: Zeitdruck statt Muskel limitiert. Ziel ${slot.targetReps}.`);
      }
      continue;
    }
    if (hitRate === 1) continue; // Steigerung unten gemeinsam
    allHit = false;
    if (hitRate >= 0.5 || mean >= startTarget * 0.85) {
      slot.targetReps = Math.min(Math.ceil(mean - 1e-9), startTarget);
      if (!codes.includes('EMOM_EVEN_PACING')) codes.push('EMOM_EVEN_PACING');
      msgs.push(`${name}: gleichmässig ${slot.targetReps} pro Runde (zuletzt ${total} Wdh., Abfall im Verlauf).`);
    } else {
      slot.targetReps = Math.max(1, Math.floor(mean));
      if (!codes.includes('EMOM_HOLD')) codes.push('EMOM_HOLD');
      msgs.push(`${name}: Ziel ${slot.targetReps}, damit alle Runden sauber gelingen.`);
    }
  }

  if (allHit && !timeLimited) {
    const capped = slots.filter((s) => !s.rest).every((s) => s.targetReps >= REP_CAP);
    const fastEnough = medianWork == null || medianWork <= interval * 0.5;
    if (!capped && fastEnough) {
      for (const s of slots) if (!s.rest) s.targetReps = Math.min(REP_CAP, s.targetReps + 1);
      codes.push('EMOM_ALL_HIT_ADD_REPS');
      msgs.push('Alle Runden erreicht: +1 Wiederholung pro Runde.');
    } else if (rounds < plan.maxRounds) {
      rounds += 1;
      codes.push('EMOM_ALL_HIT_ADD_ROUND');
      msgs.push('Alle Runden erreicht: eine Runde mehr.');
    } else {
      const loadable = slots.find((s) => !s.rest && getExercise(s.exerciseId).loadType !== 'bodyweight');
      if (loadable) {
        const ex = getExercise(loadable.exerciseId);
        loadable.load = (loadable.load ?? 0) + ex.incrementKg;
        codes.push('EMOM_ALL_HIT_ADD_LOAD');
        msgs.push(`Alle Runden erreicht: ${ex.name} mit mehr Gewicht.`);
      } else {
        codes.push('EMOM_HOLD');
        msgs.push('Alle Runden erreicht. Nächster Schritt: schwierigere Variante wählen.');
      }
    }
  }
  if (codes.length === 0) codes.push('EMOM_HOLD');
  return {
    ...plan,
    key: emomKey(slots, interval),
    intervalSec: interval,
    slots,
    rounds,
    reasonCodes: codes,
    message: msgs.join(' '),
  };
}

export interface EmomRoundDecision {
  stop: boolean;
  /** aktualisierte Ziele je Slot für die restlichen Runden */
  slotTargets: number[];
  reasonCodes: ReasonCode[];
  message: string;
}

/** Entscheidung nach jeder Runde (während der EMOM). */
export function decideEmomRound(plan: EmomPlan, currentTargets: number[], results: EmomRoundResult[]): EmomRoundDecision {
  const last = results[results.length - 1];
  const targets = [...currentTargets];
  if (!last) return { stop: false, slotTargets: targets, reasonCodes: [], message: '' };
  const total = results.reduce((a, r) => a + r.reps, 0);
  if (last.flags.includes('symptom') || last.flags.includes('pain')) {
    return { stop: true, slotTargets: targets, reasonCodes: [last.flags.includes('pain') ? 'SAFETY_PAIN_STOP' : 'SAFETY_SYMPTOM_STOP'], message: `${last.reps} erfasst. EMOM beenden. Insgesamt ${total} Wiederholungen.` };
  }
  const same = results.filter((r) => r.slotIndex === last.slotIndex);
  const prev = same[same.length - 2];
  if (last.flags.includes('breathing_limited') && prev?.flags.includes('breathing_limited')) {
    if (targets[last.slotIndex]! < (plan.slots[last.slotIndex]?.targetReps ?? 0)) {
      return { stop: true, slotTargets: targets, reasonCodes: ['EMOM_STOP_BREATHING'], message: `${last.reps} erfasst. Atmung limitiert trotz Reduktion: EMOM hier beenden. Insgesamt ${total} Wiederholungen.` };
    }
    targets[last.slotIndex] = Math.max(1, targets[last.slotIndex]! - 1);
    return { stop: false, slotTargets: targets, reasonCodes: ['EMOM_REDUCE_TIME_LIMITED'], message: `${last.reps} erfasst. Atmung limitiert: Ziel ${targets[last.slotIndex]}.` };
  }
  if (prev && last.reps < last.targetReps && prev.reps < prev.targetReps) {
    targets[last.slotIndex] = Math.max(1, Math.min(targets[last.slotIndex]!, last.reps));
    return { stop: false, slotTargets: targets, reasonCodes: ['EMOM_REDUCE_TIME_LIMITED'], message: `${last.reps} erfasst. Ziel ab jetzt ${targets[last.slotIndex]}. Insgesamt ${total}.` };
  }
  if (last.workSec != null && last.workSec > plan.intervalSec * 0.75) {
    targets[last.slotIndex] = Math.max(1, targets[last.slotIndex]! - 1);
    return { stop: false, slotTargets: targets, reasonCodes: ['EMOM_REDUCE_TIME_LIMITED'], message: `${last.reps} erfasst. Zu wenig Pause in der Minute: Ziel ${targets[last.slotIndex]}.` };
  }
  return { stop: false, slotTargets: targets, reasonCodes: ['EMOM_HOLD'], message: `${last.reps} erfasst. Insgesamt ${total}.` };
}

export interface EmomSummary {
  totalReps: number;
  rounds: number;
  repsPerExercise: Record<string, number>;
  firstHalfMean: number;
  secondHalfMean: number;
  /** relativer Abfall zweite vs. erste Hälfte */
  fatigueDrop: number;
  hardSetEquivalents: number;
}

export function summarizeEmom(results: EmomRoundResult[]): EmomSummary {
  const totalReps = results.reduce((a, r) => a + r.reps, 0);
  const repsPerExercise: Record<string, number> = {};
  for (const r of results) repsPerExercise[r.exerciseId] = (repsPerExercise[r.exerciseId] ?? 0) + r.reps;
  const half = Math.floor(results.length / 2);
  const a = results.slice(0, half);
  const b = results.slice(half);
  const mean = (xs: EmomRoundResult[]) => (xs.length ? xs.reduce((s, r) => s + r.reps, 0) / xs.length : 0);
  const fm = mean(a);
  const sm = mean(b);
  return {
    totalReps,
    rounds: results.length,
    repsPerExercise,
    firstHalfMean: fm,
    secondHalfMean: sm,
    fatigueDrop: fm > 0 ? (fm - sm) / fm : 0,
    hardSetEquivalents: Math.round(results.length * EMOM_HARD_SET_EQUIVALENT * 10) / 10,
  };
}
