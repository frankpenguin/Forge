/**
 * Ebene A – Entscheidung nach jedem Satz.
 *
 * Entscheidungstabelle SET (PRD §8.2), erste zutreffende Regel gewinnt:
 *  S1  Flag "symptom" (Schwindel, Brustschmerz, Atemnot ungewöhnlich) → Einheit beenden        SAFETY_SYMPTOM_STOP
 *  S2  Flag "pain"                          → Übung stoppen, keine Steigerung                  SAFETY_PAIN_STOP
 *  S3  Flag "technique"                     → nächster Satz −1 Schritt (≈5 %), Pause +30 s     TECHNIQUE_REDUCE
 *  S4  Geplante Sätze erreicht              → Übung beenden                                    EXERCISE_COMPLETE
 *  S5  Erster Satz weit unter Untergrenze   → Last per e1RM auf Ziel (RIR 2), −1 Schritt…−15 % BAD_DAY_REDUCE
 *  S6  Späterer Satz weit unter Untergrenze:
 *      a) Abfall zum Vorsatz normal und Pause noch nicht verlängert → Last halten, Pause +60 s FATIGUE_NORMAL_EXTEND_REST
 *      b) bereits verlängert                → Last per e1RM reduzieren                         FATIGUE_PERSISTENT_REDUCE
 *      c) Abfall ungewöhnlich gross         → reduzieren und Pause +60 s                       FATIGUE_UNUSUAL_REDUCE
 *  S7  Knapp unter Untergrenze              → Last halten (ab Satz 2: Pause +30 s)             BELOW_TARGET_HOLD
 *  S8  Deutlich zu leicht (≥ obere Grenze + 2, oder ≥ obere Grenze und RIR ≥ 3, oder RIR ≥ 4)
 *      a) Steigerung erlaubt (max. 1× pro Übung, nicht im Recovery/Deload, kein Schmerz heute)  INTRA_INCREASE
 *      b) sonst                             → Last halten, Ziel = obere Grenze                  INTRA_INCREASE_CAPPED
 *  S9  Obere Grenze + 1                     → Last halten, Ziel = obere Grenze                  ABOVE_RANGE_HOLD
 *  S10 Im Bereich und RIR ≥ 3               → Ziel +1 (bis obere Grenze)                        RIR_HIGH_RAISE_TARGET
 *  S11 Im Bereich                           → Last halten, Plan fortsetzen                      ON_TARGET_HOLD
 *  RIR-Nachfrage nur, wenn RIR unbekannt und die Antwort S8 oder die Progression verändert   ASK_RIR
 */
import type { Exercise, ReasonCode, SessionMode, SetRecord } from './types';
import { deltaFactorOf, e1rm, fallbackStep, formatLoad, fromTotalLoad, loadForReps, snap, speakLoad, stepDown, stepUp, totalLoad } from './units';
import { amount } from './history';

export interface SetCoachInput {
  exercise: Exercise;
  repMin: number;
  repMax: number;
  /** geplante Ziele je Satz (Länge = geplante Satzzahl) */
  targets: number[];
  plannedLoad: number | null;
  baseRestSec: number;
  /** Arbeitssätze dieser Übung in dieser Einheit inkl. des soeben erfassten, chronologisch */
  setsDone: SetRecord[];
  loadOptions: number[] | null;
  bodyweightKg: number | null;
  mode: SessionMode;
  /** bereits erfolgte Steigerungen innerhalb dieser Übung */
  intraIncreases: number;
  /** wurde die Pause in dieser Übung bereits wegen Ermüdung verlängert? */
  restExtended: boolean;
  /** Schmerz heute schon gemeldet (irgendeine Übung) */
  painToday: boolean;
}

export interface SetDecision {
  action: 'next_set' | 'end_exercise' | 'stop_exercise_safety' | 'end_session_safety';
  nextLoad: number | null;
  nextTarget: number | null;
  restSec: number;
  askRir: boolean;
  reasonCodes: ReasonCode[];
  /** Knappe Bestätigung + nächste Handlung (für Anzeige und Sprachausgabe) */
  message: string;
  /** aktualisierte Ziele für die restlichen Sätze */
  targets: number[];
  restExtended: boolean;
  intraIncreases: number;
}

const farBelow = (reps: number, min: number): boolean => reps <= min - Math.max(1, Math.round(min * 0.2));
/** Erwarteter Abfall pro Satz bei harten Sätzen: tiefe Wdh-Bereiche ±1, sonst ±2. */
const normalDrop = (min: number): number => (min < 6 ? 1 : 2);

export function decideNextSet(i: SetCoachInput): SetDecision {
  const ex = i.exercise;
  const last = i.setsDone[i.setsDone.length - 1];
  if (!last) throw new Error('decideNextSet ohne erfassten Satz');
  const idx = i.setsDone.length - 1;
  const planned = i.targets.length;
  const remaining = planned - i.setsDone.length;
  const reps = amount(last);
  const load = last.load ?? i.plannedLoad;
  const step = ex.incrementKg > 0 ? ex.incrementKg : fallbackStep(ex.loadType);
  const logged = confirmText(ex, last);
  const targets = [...i.targets];
  const nextIdx = i.setsDone.length;
  const plannedNext = targets[nextIdx] ?? i.repMin;
  const restBase = i.baseRestSec;
  const recoveryLike = i.mode === 'recovery' || i.mode === 'deload';

  const out = (d: Partial<SetDecision> & Pick<SetDecision, 'action' | 'reasonCodes'>, tail: string): SetDecision => ({
    nextLoad: load,
    nextTarget: d.action === 'next_set' ? plannedNext : null,
    restSec: restBase,
    askRir: false,
    targets,
    restExtended: i.restExtended,
    intraIncreases: i.intraIncreases,
    ...d,
    message: `${logged} ${tail}`.trim(),
  });

  // S1 / S2 – Sicherheit
  if (last.flags.includes('symptom')) {
    return out({ action: 'end_session_safety', reasonCodes: ['SAFETY_SYMPTOM_STOP'], nextLoad: null, restSec: 0 }, 'Training jetzt beenden. Bei anhaltenden Beschwerden medizinisch abklären lassen.');
  }
  if (last.flags.includes('pain')) {
    return out({ action: 'stop_exercise_safety', reasonCodes: ['SAFETY_PAIN_STOP'], nextLoad: null, restSec: 0 }, 'Übung stoppen. Keine weitere Belastung für diese Stelle. Weiter mit einer schmerzfreien Übung oder Training beenden.');
  }

  // S3 – Technik
  if (last.flags.includes('technique') && remaining > 0) {
    const nl = load == null ? null : stepDown(load, i.loadOptions, step);
    return out({ action: 'next_set', reasonCodes: ['TECHNIQUE_REDUCE'], nextLoad: nl, restSec: restBase + 30 }, `Technik geht vor. Nächster Satz ${formatLoad(ex.loadType, nl)}, ${plannedNext} Wiederholungen. ${restText(restBase + 30)}`);
  }

  // RIR-Nachfrage: nur wenn sie die Entscheidung verändert
  const intraAllowed = !recoveryLike && !i.painToday && i.intraIncreases < 1 && ex.loadType !== 'bodyweight' && ex.measure !== 'seconds' && load != null;
  const atOrAboveTop = reps >= i.repMax;
  const unknownRir = last.rir == null;

  // S4 – Übung abgeschlossen
  if (remaining <= 0) {
    const allTop = i.setsDone.slice(0, planned).every((s) => amount(s) >= i.repMax);
    const ask = allTop && unknownRir && ex.loadType !== 'bodyweight' && ex.measure !== 'seconds';
    return out({ action: 'end_exercise', reasonCodes: ask ? ['EXERCISE_COMPLETE', 'ASK_RIR'] : ['EXERCISE_COMPLETE'], askRir: ask, nextLoad: null, restSec: 0 }, ask ? 'Übung erledigt. Wie viele Wiederholungen wären noch gegangen?' : 'Übung erledigt.');
  }

  const tooLight =
    (ex.measure !== 'seconds' && reps >= i.repMax + 2) || (atOrAboveTop && (last.rir ?? -1) >= 3) || (reps >= plannedNext && (last.rir ?? -1) >= 4);

  // S5 / S6 – deutlich unter der Untergrenze
  if (farBelow(reps, i.repMin) && ex.measure !== 'seconds') {
    const reduced = reduceTo(i, last, step);
    if (idx === 0) {
      targets.fill(i.repMin, nextIdx);
      return out(
        { action: 'next_set', reasonCodes: ['BAD_DAY_REDUCE'], nextLoad: reduced, nextTarget: i.repMin, restSec: restBase + 30 },
        `Heute deutlich unter Ziel. Nächster Satz ${formatLoad(ex.loadType, reduced)}, ${i.repMin} Wiederholungen. ${restText(restBase + 30)}`,
      );
    }
    const prev = i.setsDone[idx - 1]!;
    const drop = amount(prev) - reps;
    const prevOk = amount(prev) >= i.repMin;
    if (prevOk && drop <= normalDrop(i.repMin) + 1 && !i.restExtended) {
      return out(
        { action: 'next_set', reasonCodes: ['FATIGUE_NORMAL_EXTEND_REST'], nextTarget: Math.max(i.repMin, reps + 1), restSec: restBase + 60, restExtended: true },
        `Gewicht bleibt. Längere Pause: ${restText(restBase + 60, true)}`,
      );
    }
    const code: ReasonCode = prevOk && drop > normalDrop(i.repMin) + 1 ? 'FATIGUE_UNUSUAL_REDUCE' : 'FATIGUE_PERSISTENT_REDUCE';
    targets.fill(i.repMin, nextIdx);
    return out(
      { action: 'next_set', reasonCodes: [code], nextLoad: reduced, nextTarget: i.repMin, restSec: restBase + 60, restExtended: true },
      `Nächster Satz ${formatLoad(ex.loadType, reduced)}, ${i.repMin} Wiederholungen. ${restText(restBase + 60)}`,
    );
  }

  // S7 – knapp unter der Untergrenze
  if (reps < i.repMin) {
    const rest = idx >= 1 ? restBase + 30 : restBase;
    const nt = Math.max(i.repMin, Math.min(plannedNext, reps + 1));
    return out({ action: 'next_set', reasonCodes: ['BELOW_TARGET_HOLD'], nextTarget: nt, restSec: rest }, `Gewicht bleibt. Nächster Satz: ${nt}. ${restText(rest)}`);
  }

  // S8 – deutlich zu leicht
  if (tooLight) {
    if (intraAllowed) {
      const tb = totalLoad(ex, load, i.bodyweightKg) ?? load ?? 0;
      const up = stepUp(load!, step, i.loadOptions, tb, 0.1, deltaFactorOf(ex.loadType));
      if (up && !up.tooLarge) {
        const nt = Math.max(i.repMin, Math.min(plannedNext, i.repMax));
        return out(
          { action: 'next_set', reasonCodes: ['INTRA_INCREASE'], nextLoad: up.load, nextTarget: nt, intraIncreases: i.intraIncreases + 1 },
          `Klar zu leicht. Nächster Satz ${formatLoad(ex.loadType, up.load)}, ${nt} Wiederholungen. ${restText(restBase)}`,
        );
      }
    }
    targets.fill(i.repMax, nextIdx);
    return out({ action: 'next_set', reasonCodes: ['INTRA_INCREASE_CAPPED'], nextTarget: i.repMax }, `Gewicht bleibt, Ziel ${i.repMax}. Steigerung nächstes Mal. ${restText(restBase)}`);
  }

  // RIR fragen, wenn obere Grenze erreicht und eine Steigerung im Raum steht
  if (atOrAboveTop && unknownRir && intraAllowed) {
    return out({ action: 'next_set', reasonCodes: ['ASK_RIR'], askRir: true, nextTarget: i.repMax }, `Wie viele wären noch gegangen? ${restText(restBase)}`);
  }

  // S9 – knapp über dem Bereich
  if (reps > i.repMax) {
    targets.fill(i.repMax, nextIdx);
    return out({ action: 'next_set', reasonCodes: ['ABOVE_RANGE_HOLD'], nextTarget: i.repMax }, `Gewicht bleibt. Nächster Satz: ${i.repMax}. ${restText(restBase)}`);
  }

  // S10 – im Bereich, viel Reserve
  if ((last.rir ?? -1) >= 3 && plannedNext < i.repMax) {
    const nt = Math.min(i.repMax, Math.max(plannedNext, reps) + 1);
    targets[nextIdx] = nt;
    return out({ action: 'next_set', reasonCodes: ['RIR_HIGH_RAISE_TARGET'], nextTarget: nt }, `Gewicht bleibt. Nächster Satz: ${nt}. ${restText(restBase)}`);
  }

  // S11 – im Plan
  const nt = plannedNext;
  return out({ action: 'next_set', reasonCodes: ['ON_TARGET_HOLD'], nextTarget: nt }, `Gleiches Gewicht. Nächster Satz: ${rangeText(nt, i.repMax, ex)}. ${restText(restBase)}`);
}

/** Last so wählen, dass die Untergrenze mit ca. 1 Wdh. Reserve erreichbar ist (PRD §8.2 S5); −1 Schritt … −15 %. */
function reduceTo(i: SetCoachInput, last: SetRecord, step: number): number | null {
  const ex = i.exercise;
  const load = last.load ?? i.plannedLoad;
  if (load == null || ex.loadType === 'bodyweight') return load;
  const total = totalLoad(ex, load, i.bodyweightKg);
  const minByStep = stepDown(load, i.loadOptions, step);
  if (total == null || last.reps == null) return minByStep;
  const e = e1rm(total, Math.max(1, last.reps), last.rir);
  if (e == null) return minByStep;
  const targetTotal = Math.max(loadForReps(e, i.repMin, 1), total * 0.85);
  const asLoad = fromTotalLoad(ex, targetTotal, i.bodyweightKg);
  if (asLoad == null) return minByStep;
  const snapped = snap(Math.max(0, asLoad), i.loadOptions, 'down', step);
  return Math.min(snapped, minByStep);
}

function rangeText(target: number, max: number, ex: Exercise): string {
  const unit = ex.measure === 'seconds' ? ' Sekunden' : ex.measure === 'repsPerSide' ? ' je Seite' : '';
  return target < max ? `${target} bis ${max}${unit}` : `${target}${unit}`;
}

export function restText(sec: number, short = false): string {
  if (sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  const t = m === 0 ? `${s} Sekunden` : s === 0 ? (m === 1 ? 'eine Minute' : `${m} Minuten`) : `${m}:${String(s).padStart(2, '0')} Minuten`;
  return short ? `${t}.` : `${t} Pause.`;
}

export function confirmText(ex: Exercise, s: SetRecord): string {
  const n = amount(s);
  const what = ex.measure === 'seconds' ? `${n} Sekunden` : ex.measure === 'repsPerSide' ? `${n} je Seite` : n === 1 ? 'Eine Wiederholung' : `${n} Wiederholungen`;
  const load = ex.loadType === 'bodyweight' ? '' : s.load == null ? '' : ex.loadType === 'added' && s.load === 0 ? ' ohne Zusatzgewicht' : ` mit ${speakLoad(ex.loadType, s.load).replace(/^plus /, '')}`;
  return `${what}${load} erfasst.`;
}
