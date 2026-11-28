/**
 * Ebene C/D-Brücke: Ziel für die nächste Ausführung einer Progressionsspur (Double Progression).
 *
 * Regeln (Entscheidungstabelle PROG, PRD §8.3):
 *  P0  Keine Daten                       → Template-Last, Ziel = Untergrenze, RIR 2–3   PROG_NO_DATA_CALIBRATE
 *  P1  Manuelle Ziellast aktiv           → diese Last, Ziel = Untergrenze               PROG_MANUAL_OVERRIDE
 *  P2  Schmerz in letzter Ausführung     → Last halten, Ziel = Untergrenze              PROG_PAIN_HOLD
 *  P3  Alle geplanten Sätze am oberen Ende (oder P3': nur letzter Satz −1, zweimal in Folge bzw. mit RIR ≥ 1):
 *      a) letzter Satz RIR 0 und nicht schon bestätigt → halten                        PROG_CONFIRM_BEFORE_INCREASE
 *      b) Laststeigerung möglich und ≤ 7,5 % der Gesamtlast → +1 Schritt, Ziel = unten   PROG_LOAD_UP
 *      c) Schritt zu gross                → Wiederholungsbereich +2 erweitern           PROG_STEP_TOO_LARGE_EXTEND_REPS
 *      d) keine Last möglich (Körpergewicht) → schwerere Variante / Bereich erweitern / Satz +1
 *  P4  Weit über dem Bereich (Ø ≥ obere Grenze + 2) → e1RM-basiert neu kalibrieren, max. +10 %  PROG_RECALIBRATE_UP
 *  P5  Mehrheit der Sätze unter Untergrenze:
 *      a) erstmals                         → halten, Ziel = Untergrenze                PROG_HOLD_MISS
 *      b) zweimal in Folge                 → ca. −5 % (ein Schritt)                     PROG_LOAD_DOWN_REPEATED_MISS
 *  P6  Teiltraining (weniger Sätze als geplant) → Last halten, Ziele fortschreiben        PROG_PARTIAL_HOLD
 *  P7  Sonst                               → Wiederholungen steigern                     PROG_REPS_UP
 *      Ziel je Satz = clamp(min(bester Satz, Wdh_i + 1), unten, oben);
 *      alle Sätze gleich & unter oben → erste Hälfte +1.
 */
import type { EquipmentProfile, Exercise, ExercisePrescription, ReasonCode } from './types';
import { getExercise, EXERCISE_BY_ID, trackKeyOf } from './library';
import { activeOverride, amount, exposures, type Exposure, type History } from './history';
import { deltaFactorOf, e1rm, fallbackStep, fromTotalLoad, loadForReps, loadOptions, r2, snap, stepDown, stepUp, totalLoad } from './units';

export interface TrackTarget {
  exerciseId: string;
  trackKey: string;
  repMin: number;
  repMax: number;
  sets: number;
  load: number | null;
  targets: number[];
  /** Ziel-RIR-Bereich (Hinweis für Nutzer und Satz-Coach) */
  targetRir: [number, number];
  reasonCodes: ReasonCode[];
  message: string;
  /** Last ist ein unbestätigter Vorschlag */
  needsConfirmation: boolean;
  lastSummary: string | null;
  /** Variantenwechsel vorgeschlagen (bestätigungspflichtig) */
  suggestVariant: string | null;
}

const RIR_BY_INTENT: Record<ExercisePrescription['intent'], [number, number]> = {
  strength: [1, 3],
  hypertrophy: [1, 2],
  endurance: [1, 3],
  conditioning: [2, 4],
};

export function summarize(e: Exposure, ex: Exercise): string {
  const reps = e.sets.map(amount).join('/');
  const unit = ex.measure === 'seconds' ? ' s' : '';
  if (ex.loadType === 'bodyweight' || e.workLoad == null) return `${reps}${unit}`;
  const l = Number.isInteger(e.workLoad) ? String(e.workLoad) : String(e.workLoad).replace('.', ',');
  const prefix = ex.loadType === 'added' ? (e.workLoad === 0 ? 'KG' : `+${l} kg`) : ex.loadType === 'perHand' ? `2×${l} kg` : `${l} kg`;
  return `${prefix}, ${reps}${unit}`;
}

function fill(n: number, v: number): number[] {
  return Array.from({ length: n }, () => v);
}

export interface ProgressionInput {
  prescription: ExercisePrescription;
  history: History;
  equipment: EquipmentProfile | null;
  /** Spur-Override, z. B. bei Ersatzübung mit eigenem Bereich */
  exerciseId?: string;
  repRange?: [number, number];
}

export function nextTarget(input: ProgressionInput): TrackTarget {
  const pr = input.prescription;
  const exerciseId = input.exerciseId ?? pr.exerciseId;
  const ex = getExercise(exerciseId);
  const [repMin, repMax] = input.repRange ?? [pr.repMin, pr.repMax];
  const trackKey = trackKeyOf(exerciseId, repMin, repMax);
  const n = pr.sets;
  const bw = input.history.bodyweightKg;
  const opts = loadOptions(ex, input.equipment);
  const step = ex.incrementKg > 0 ? ex.incrementKg : fallbackStep(ex.loadType);
  const targetRir = RIR_BY_INTENT[pr.intent];
  const exps = exposures(input.history, trackKey);
  const last = exps[0];
  const base = {
    exerciseId,
    trackKey,
    repMin,
    repMax,
    sets: n,
    targetRir,
    needsConfirmation: false,
    lastSummary: last ? summarize(last, ex) : null,
    suggestVariant: null as string | null,
  };
  const noLoad = ex.loadType === 'bodyweight';
  const templateLoad = noLoad ? 0 : input.exerciseId && input.exerciseId !== pr.exerciseId ? null : (pr.load ?? null);

  // P1 – manuelle Ziellast
  const ov = activeOverride(input.history, trackKey, last?.date ?? null);
  if (ov) {
    return { ...base, load: ov.load, targets: fill(n, repMin), reasonCodes: ['PROG_MANUAL_OVERRIDE'], message: 'Manuell gesetzte Ziellast.' };
  }

  // P0 – keine Daten
  if (!last) {
    return {
      ...base,
      load: templateLoad,
      targets: fill(n, repMin),
      targetRir: [2, 3],
      needsConfirmation: !noLoad,
      reasonCodes: ['PROG_NO_DATA_CALIBRATE'],
      message: templateLoad == null && !noLoad ? 'Noch keine Daten: Startgewicht im ersten Satz bestimmen (2–3 Wiederholungen Reserve).' : 'Noch keine Daten: konservativ starten (2–3 Wiederholungen Reserve).',
    };
  }

  const load = last.workLoad;
  const reps = last.sets.map(amount);
  const isBaseline = last.source === 'baseline';
  const baselineCode: ReasonCode[] = isBaseline ? ['PROG_BASELINE'] : [];
  const totalBase = (load != null ? totalLoad(ex, load, bw) : null) ?? (load ?? 0) * (ex.loadType === 'perHand' ? 2 : 1);

  // P2 – Schmerz
  if (last.hadPain) {
    return { ...base, load, targets: fill(n, repMin), reasonCodes: [...baselineCode, 'PROG_PAIN_HOLD'], message: 'Letztes Mal Beschwerden: keine Steigerung. Bei erneuten Schmerzen Übung abbrechen.' };
  }

  const plannedSets = last.plannedSets ?? n;
  const completedAll = reps.length >= Math.min(plannedSets, n);
  const strictTop = completedAll && reps.length >= n && reps.slice(0, n).every((r) => r >= repMax);
  // P3' – nahezu oben: alle Sätze am oberen Ende ausser dem letzten (−1). Zählt als erreicht, wenn
  // es zweimal in Folge gelingt oder der letzte Satz mit Reserve (RIR ≥ 1) endete.
  const nearTop = (e: Exposure | undefined): boolean => {
    if (!e || e.workLoad !== load) return false;
    const r = e.sets.slice(0, n).map(amount);
    return r.length >= n && r.slice(0, n - 1).every((x) => x >= repMax) && r[n - 1]! >= repMax - 1;
  };
  const lastSetRir = last.sets[Math.min(n, last.sets.length) - 1]?.rir ?? null;
  const nearTopConfirmed = n >= 3 && repMax > repMin && completedAll && nearTop(last) && (nearTop(exps[1]) || (lastSetRir != null && lastSetRir >= 1));
  const allAtTop = strictTop || nearTopConfirmed;

  // P4 – deutlich zu leicht
  const avg = reps.length ? reps.reduce((a, b) => a + b, 0) / reps.length : 0;
  if (!noLoad && load != null && completedAll && avg >= repMax + 2 && ex.measure !== 'seconds') {
    const best = last.sets.reduce<number | null>((acc, s) => {
      const t = totalLoad(ex, s.load, bw);
      if (t == null || s.reps == null) return acc;
      const e = e1rm(t, s.reps, s.rir);
      return e != null && (acc == null || e > acc) ? e : acc;
    }, null);
    let newLoad: number | null = null;
    if (best != null) {
      const tgtTotal = loadForReps(best, repMin + 1, 2);
      const asLoad = fromTotalLoad(ex, Math.min(tgtTotal, totalBase * 1.1), bw);
      if (asLoad != null) newLoad = snap(asLoad, opts, 'down', step);
    }
    if (newLoad == null || newLoad <= load) {
      const up = stepUp(load, step, opts, totalBase, 0.1, deltaFactorOf(ex.loadType));
      // Zu grosser Schritt → nicht hier steigern, sondern über P3c (Wiederholungen erweitern)
      newLoad = up && !up.tooLarge ? up.load : load;
    }
    if (newLoad > load) {
      return { ...base, load: newLoad, targets: fill(n, repMin), reasonCodes: [...baselineCode, 'PROG_RECALIBRATE_UP'], message: `Deutlich über dem Zielbereich. Neu kalibriert: ${fmt(newLoad)} kg.` };
    }
  }

  // P3 – alle Sätze am oberen Ende
  if (allAtTop) {
    const lastRir = last.sets[last.sets.length - 1]?.rir;
    const prev = exps[1];
    const prevAlsoTop = prev != null && prev.workLoad === load && prev.sets.length >= n && prev.sets.slice(0, n).every((s) => amount(s) >= repMax);
    if (lastRir === 0 && !prevAlsoTop) {
      return { ...base, load, targets: fill(n, repMax), reasonCodes: [...baselineCode, 'PROG_CONFIRM_BEFORE_INCREASE'], message: 'Oberes Ziel erreicht, aber ohne Reserve. Einmal bestätigen, dann steigern.' };
    }
    if (ex.measure === 'seconds' && pr.intent === 'conditioning') {
      return { ...base, load, targets: fill(n, repMax), reasonCodes: [...baselineCode, 'PROG_REPS_UP'], message: 'Konditionsteil: Zeit halten.' };
    }
    if (!noLoad && load != null) {
      const up = stepUp(load, step, opts, totalBase, 0.075, deltaFactorOf(ex.loadType));
      if (up && !up.tooLarge) {
        return {
          ...base,
          load: up.load,
          targets: fill(n, repMin),
          reasonCodes: [...baselineCode, 'PROG_LOAD_UP'],
          message: `Alle Sätze am oberen Ende. Steigerung auf ${fmt(up.load)} kg${ex.loadType === 'added' ? ' Zusatz' : ''}.`,
        };
      }
      if (up && up.tooLarge) {
        const cap = repMax + 3;
        // Sehr grosse Sprünge (> 25 %, z. B. nur 10er-Scheiben) nie automatisch: Wdh. weiter erweitern
        if (up.relativeJump > 0.25) {
          return {
            ...base,
            load,
            targets: repTargets(reps, n, repMin, repMax + 5),
            reasonCodes: [...baselineCode, 'PROG_STEP_TOO_LARGE_EXTEND_REPS'],
            message: `Nächster verfügbarer Schritt wäre +${Math.round(up.relativeJump * 100)} %. Last halten; kleinere Scheiben würden eine Steigerung ermöglichen.`,
          };
        }
        if (reps.slice(0, n).every((r) => r >= cap)) {
          return {
            ...base,
            load: up.load,
            targets: fill(n, repMin),
            reasonCodes: [...baselineCode, 'PROG_LOAD_UP'],
            message: `Erweiterter Bereich erreicht. Steigerung auf ${fmt(up.load)} kg${ex.loadType === 'added' ? ' Zusatz' : ''}.`,
          };
        }
        return {
          ...base,
          load,
          targets: repTargets(reps, n, repMax, cap),
          reasonCodes: [...baselineCode, 'PROG_STEP_TOO_LARGE_EXTEND_REPS'],
          message: `Nächster Gewichtsschritt wäre zu gross (${Math.round(up.relativeJump * 100)} %). Erst Wiederholungen bis ${cap} steigern.`,
        };
      }
    }
    // d) ohne Laststeigerung: Variante vorschlagen, Wiederholungen weiter steigern, dann Satz +1
    const cap = repMax + 5;
    if (ex.harderVariant && EXERCISE_BY_ID.has(ex.harderVariant)) {
      const hv = getExercise(ex.harderVariant);
      return {
        ...base,
        load,
        targets: repTargets(reps, n, repMin, cap),
        suggestVariant: ex.harderVariant,
        reasonCodes: [...baselineCode, 'PROG_VARIANT_UP'],
        message: `Oberes Ziel erreicht. Vorschlag: auf ${hv.name}${hv.variant ? ` (${hv.variant})` : ''} wechseln.`,
      };
    }
    if (n < 5 && reps.slice(0, n).every((r) => r >= cap)) {
      return { ...base, sets: n + 1, load, targets: fill(n + 1, repMax), reasonCodes: [...baselineCode, 'PROG_ADD_SET'], message: 'Wiederholungsobergrenze erreicht, keine Laststeigerung möglich: ein Satz mehr.' };
    }
    return { ...base, load, targets: repTargets(reps, n, repMin, cap), reasonCodes: [...baselineCode, 'PROG_NO_LOAD_STEP_EXTEND_REPS'], message: 'Keine Laststeigerung möglich: Wiederholungen weiter steigern.' };
  }

  // P5 – Mehrheit unter der Untergrenze
  const below = reps.filter((r) => r < repMin).length;
  if (completedAll && below >= Math.ceil(Math.min(n, reps.length) / 2) && reps.length > 0) {
    const prev = exps[1];
    const prevMiss = prev != null && prev.workLoad === load && prev.sets.filter((s) => amount(s) < repMin).length >= Math.ceil(Math.min(n, prev.sets.length) / 2);
    if (prevMiss && !noLoad && load != null) {
      const down = Math.max(snap(load * 0.95, opts, 'down', step), 0);
      const newLoad = down < load ? down : stepDown(load, opts, step);
      return { ...base, load: newLoad, targets: fill(n, repMin), reasonCodes: [...baselineCode, 'PROG_LOAD_DOWN_REPEATED_MISS'], message: `Zweimal in Folge unter dem Zielbereich. Leicht reduziert auf ${fmt(newLoad)} kg, dann wieder aufbauen.` };
    }
    return { ...base, load, targets: fill(n, repMin), reasonCodes: [...baselineCode, 'PROG_HOLD_MISS'], message: 'Letztes Mal unter dem Zielbereich. Gewicht halten, Ziel: Untergrenze in allen Sätzen.' };
  }

  // P6 – Teiltraining: Ziele aus den absolvierten Sätzen fortschreiben
  const partial = !completedAll || reps.length < n;
  const targets = repTargets(reps, n, repMin, repMax);
  if (partial) {
    return { ...base, load, targets, reasonCodes: [...baselineCode, 'PROG_PARTIAL_HOLD'], message: 'Letztes Mal nicht alle Sätze absolviert. Gewicht halten.' };
  }

  // P7 – Wiederholungen steigern
  return {
    ...base,
    load,
    targets,
    reasonCodes: [...baselineCode, 'PROG_REPS_UP'],
    message: `Gewicht halten, Wiederholungen steigern: ${targets.join('/')}.`,
  };
}

/** Double-Progression-Ziele je Satz. */
export function repTargets(reps: number[], n: number, repMin: number, repMax: number): number[] {
  if (reps.length === 0) return fill(n, repMin);
  const src = Array.from({ length: n }, (_, i) => reps[i] ?? reps[reps.length - 1]!);
  const best = Math.max(...src);
  const allEqual = src.every((r) => r === src[0]);
  if (allEqual && best < repMax) {
    const half = Math.ceil(n / 2);
    return src.map((r, i) => clamp(i < half ? r + 1 : r, repMin, repMax));
  }
  return src.map((r) => clamp(Math.min(best, r + 1), repMin, repMax));
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : String(r2(n)).replace('.', ','));
