import type { ReasonCode } from '../engine/types';

export const fmtNum = (n: number | null | undefined): string => (n == null ? '–' : Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ','));

export function fmtClock(ms: number): string {
  const neg = ms < 0;
  const t = Math.round(Math.abs(ms) / 1000);
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${neg ? '+' : ''}${m}:${String(s).padStart(2, '0')}`;
}

export function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString('de-CH', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' });
}
export function fmtTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
}

/** Erklärung der Begründungscodes in Klartext (Coach-Ansicht). */
export const REASON_TEXT: Partial<Record<ReasonCode, string>> = {
  SAFETY_SYMPTOM_STOP: 'Sicherheitsstopp wegen Symptomen',
  SAFETY_PAIN_STOP: 'Übung wegen Schmerzen gestoppt',
  TECHNIQUE_REDUCE: 'Technik geht vor: Gewicht reduziert',
  ON_TARGET_HOLD: 'Im Zielbereich: Gewicht gehalten',
  BELOW_TARGET_HOLD: 'Knapp unter Ziel: Gewicht gehalten',
  FATIGUE_NORMAL_EXTEND_REST: 'Normale Ermüdung: längere Pause',
  FATIGUE_PERSISTENT_REDUCE: 'Anhaltende Ermüdung: Gewicht reduziert',
  FATIGUE_UNUSUAL_REDUCE: 'Ungewöhnlicher Leistungsabfall: reduziert',
  BAD_DAY_REDUCE: 'Schwacher Tag: erster Satz deutlich unter Ziel',
  RIR_HIGH_RAISE_TARGET: 'Viel Reserve: Wiederholungsziel erhöht',
  ABOVE_RANGE_HOLD: 'Über dem Bereich: Steigerung beim nächsten Mal',
  INTRA_INCREASE: 'Klar zu leicht: einmalige Steigerung',
  INTRA_INCREASE_CAPPED: 'Zu leicht, aber keine weitere Steigerung heute',
  EXERCISE_COMPLETE: 'Übung abgeschlossen',
  ASK_RIR: 'Reserve erfragt, weil sie die Entscheidung ändert',
  TIME_CUT_SETS: 'Zeit angepasst',
  PLAN_FITS: 'Plan passt in die Zeit',
  PLAN_DROP_OPTIONAL: 'Optionale Übungen gestrichen',
  PLAN_REDUCE_ACCESSORY_SETS: 'Ergänzungsübungen gekürzt',
  PLAN_SUPERSET_ACCESSORIES: 'Ergänzungsübungen als Supersatz',
  PLAN_DROP_ACCESSORY: 'Ergänzungsübung gestrichen',
  PLAN_REDUCE_SECONDARY_SETS: 'Sekundärübungen gekürzt',
  PLAN_DROP_SECONDARY: 'Übung gestrichen (Zeit)',
  PLAN_REDUCE_PRIMARY_SETS: 'Hauptübung auf Mindestsätze',
  PLAN_QUICK_EMOM: 'Wenig Zeit: EMOM statt schwerer Sätze',
  PLAN_BACKFILL: 'Restzeit mit reduzierten Sätzen genutzt',
  PLAN_EQUIPMENT_SUBSTITUTE: 'Ersatz wegen Equipment',
  PLAN_EQUIPMENT_DROP: 'Übung entfällt (Equipment)',
  PLAN_READINESS_LOW: 'Tagesform tief: konservativ',
  PLAN_REENTRY_AFTER_GAP: 'Wiedereinstieg nach Pause',
  PLAN_DELOAD: 'Entlastung',
  PLAN_RECOVERY: 'Recovery',
  PROG_BASELINE: 'Basis aus bestätigtem Log',
  PROG_NO_DATA_CALIBRATE: 'Noch keine Daten: kalibrieren',
  PROG_REPS_UP: 'Double Progression: Wiederholungen steigern',
  PROG_LOAD_UP: 'Ziel erreicht: Gewicht steigern',
  PROG_CONFIRM_BEFORE_INCREASE: 'Ohne Reserve erreicht: erst bestätigen',
  PROG_STEP_TOO_LARGE_EXTEND_REPS: 'Gewichtsschritt zu gross: erst mehr Wiederholungen',
  PROG_HOLD_MISS: 'Unter Ziel: Gewicht halten',
  PROG_LOAD_DOWN_REPEATED_MISS: 'Zweimal unter Ziel: leicht reduziert',
  PROG_RECALIBRATE_UP: 'Deutlich zu leicht: neu kalibriert',
  PROG_PAIN_HOLD: 'Nach Beschwerden: keine Steigerung',
  PROG_PARTIAL_HOLD: 'Teiltraining: Gewicht halten',
  PROG_MANUAL_OVERRIDE: 'Manuelle Ziellast',
  PROG_VARIANT_UP: 'Schwierigere Variante vorgeschlagen',
  PROG_NO_LOAD_STEP_EXTEND_REPS: 'Ohne Zusatzlast: Wiederholungen steigern',
  PROG_ADD_SET: 'Zusätzlicher Satz',
  CYCLE_NEXT_IN_ORDER: 'Nächste Einheit im Zyklus',
  CYCLE_REPEAT_INCOMPLETE: 'Letzte Einheit unvollständig: wiederholen',
  CYCLE_SKIP_FATIGUED: 'Muskelgruppe noch ermüdet: andere Einheit vorgezogen',
  CYCLE_GAP_REENTRY: 'Längere Pause erkannt',
  EMOM_EVEN_PACING: 'EMOM: gleichmässiges Pacing',
  EMOM_ALL_HIT_ADD_REPS: 'EMOM: alle Runden erreicht, +1 Wdh.',
  EMOM_ALL_HIT_ADD_ROUND: 'EMOM: alle Runden erreicht, +1 Runde',
  EMOM_ALL_HIT_ADD_LOAD: 'EMOM: mehr Gewicht',
  EMOM_HOLD: 'EMOM: Ziel halten',
  EMOM_REDUCE_TIME_LIMITED: 'EMOM: Zeit/Atmung limitiert, Ziel reduziert',
  EMOM_SWITCH_LONGER_INTERVAL: 'EMOM: längeres Intervall',
  EMOM_STOP_BREATHING: 'EMOM beendet (Atmung)',
};

export const reasonText = (c: ReasonCode): string => REASON_TEXT[c] ?? c;
