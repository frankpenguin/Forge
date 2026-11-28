/**
 * FORGE Training Engine – Domänentypen.
 * Framework-unabhängig. Keine DOM-, Browser- oder Zeitabhängigkeiten:
 * Die aktuelle Zeit wird immer als Parameter (`now`, Millisekunden) übergeben.
 */

export const ENGINE_VERSION = 'engine-1.0.0';

/** Wie das Gewicht einer Übung zu lesen ist. */
export type LoadType =
  | 'external' // Gesamtgewicht am Gerät (Langhantel inkl. Stange)
  | 'added' // Zusatzgewicht zum Körpergewicht (Dips, Klimmzüge)
  | 'bodyweight' // ohne messbare Zusatzlast
  | 'perHand'; // Gewicht pro Hand (Kurzhanteln, Farmer Walk)

/** Was gezählt wird. */
export type Measure = 'reps' | 'repsPerSide' | 'seconds';

export type Muscle =
  | 'chest'
  | 'front_delts'
  | 'side_delts'
  | 'rear_delts'
  | 'triceps'
  | 'lats'
  | 'upper_back'
  | 'biceps'
  | 'forearms'
  | 'quads'
  | 'glutes'
  | 'hamstrings'
  | 'calves'
  | 'core'
  | 'conditioning';

export type Pattern =
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'carry'
  | 'isolation_upper'
  | 'isolation_lower'
  | 'conditioning';

export type EquipmentId =
  | 'barbell'
  | 'plates'
  | 'bench'
  | 'rack'
  | 'dip_station'
  | 'pullup_bar'
  | 'dip_belt'
  | 'dumbbells'
  | 'kettlebell'
  | 'bands'
  | 'rings'
  | 'jump_rope'
  | 'pushup_handles'
  | 'cable'
  | 'low_bar'; // Tisch/Stange für Australian Pull-ups

export interface Exercise {
  id: string;
  name: string;
  variant?: string;
  primary: Muscle[];
  secondary: Muscle[];
  pattern: Pattern;
  requires: EquipmentId[];
  loadType: LoadType;
  measure: Measure;
  /** bevorzugter Gewichtsschritt in kg (in der Semantik des loadType) */
  incrementKg: number;
  /** Anteil des Körpergewichts, der bewegt wird (für Gesamtlast-Vergleiche). */
  bodyweightFactor: number;
  alternatives: string[];
  cues: string[];
  category: 'compound' | 'isolation' | 'carry' | 'conditioning';
  /** Eignung für EMOM (moderate Last, kurze Ausführung). */
  emomSuitable: boolean;
  /** Schwere Grundübung, braucht Aufwärmsätze. */
  needsRampUp: boolean;
  /** Wiederholungsbereich, wenn die Übung als Ersatz einspringt (eigene Progressionsspur). */
  defaultRepRange?: [number, number];
  /** Nächstschwierigere Variante (Progression ohne Zusatzlast). */
  harderVariant?: string;
}

export type Role = 'primary' | 'secondary' | 'accessory';
export type Intent = 'strength' | 'hypertrophy' | 'endurance' | 'conditioning';

export interface ExercisePrescription {
  exerciseId: string;
  sets: number;
  minSets: number;
  repMin: number;
  repMax: number;
  /** Initiale Ziellast (kg, Semantik des loadType). undefined = ohne Last / unbekannt */
  load?: number;
  restSec: number;
  role: Role;
  /** 1 = wichtigste Übung */
  priority: number;
  intent: Intent;
  optional?: boolean;
  /** Übungen mit gleicher Gruppe dürfen als Supersatz kombiniert werden. */
  pairGroup?: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  /** Kurzbeschreibung des Schwerpunkts */
  focus: string;
  structure: 'ppl' | 'fullbody' | 'vacation';
  exercises: ExercisePrescription[];
}

export type SessionMode =
  | 'auto'
  | 'regular'
  | 'quick'
  | 'strength'
  | 'hypertrophy'
  | 'emom'
  | 'bodyweight'
  | 'vacation'
  | 'recovery'
  | 'deload'
  | 'custom';

export type SetType = 'warmup' | 'work' | 'drop' | 'emom' | 'backoff';
export type DataQuality = 'measured' | 'inferred' | 'estimated' | 'imported_unverified' | 'imported_verified';
export type InputSource = 'voice' | 'dictation' | 'manual' | 'import' | 'engine';
export type SetFlag = 'pain' | 'technique' | 'failure' | 'symptom' | 'breathing_limited';

export interface SetRecord {
  id: string;
  sessionId: string;
  exerciseId: string;
  /** Progressions-Spur, z. B. "bench_press@3-5" */
  trackKey: string;
  /** Position der Übung in der Einheit (0-basiert) */
  exerciseIndex: number;
  setNumber: number;
  type: SetType;
  loadType: LoadType;
  targetLoad: number | null;
  /** kg in der Semantik des loadType; null = unbekannt; 0 = ohne Zusatzlast */
  load: number | null;
  /** Körpergewicht zum Zeitpunkt (Snapshot), falls bekannt */
  bodyweightKg: number | null;
  targetReps: number | null;
  reps: number | null;
  seconds: number | null;
  /** RIR; null = unbekannt (niemals erfinden) */
  rir: number | null;
  restBeforeSec: number | null;
  /** Dropsatz → verweist auf den Satz davor */
  parentSetId: string | null;
  emomRound: number | null;
  emomWorkSec: number | null;
  timestamp: number;
  source: InputSource;
  quality: DataQuality;
  flags: SetFlag[];
  note?: string;
}

export type SessionStatus = 'planned' | 'active' | 'paused' | 'completed' | 'partial' | 'abandoned';

export interface SessionRecord {
  id: string;
  startedAt: number;
  endedAt: number | null;
  templateId: string | null;
  mode: SessionMode;
  equipmentProfileId: string;
  plannedMinutes: number;
  dayGoal: string;
  status: SessionStatus;
  readiness: number | null; // 1–5, optional
  /** Hat die Einheit die Kernbelastung erreicht (für Zyklusfortschritt)? */
  coreCompleted: boolean;
  /** Snapshot des Plans beim Start (für Abweichungen und Teiltrainings) */
  planned: PlannedExerciseSnapshot[];
  note?: string;
}

export interface PlannedExerciseSnapshot {
  exerciseId: string;
  trackKey: string;
  role: Role;
  sets: number;
  targets: number[];
  load: number | null;
}

/** Manuell gesetzte Ziellast; gilt, solange sie neuer ist als die letzte Ausführung. */
export interface TrackOverride {
  trackKey: string;
  load: number;
  at: number;
  note?: string;
}

export interface PlateSpec {
  kg: number;
  /** Anzahl Scheiben (nicht Paare) */
  count: number;
}

export interface EquipmentProfile {
  id: string;
  name: string;
  items: EquipmentId[];
  barbellKg: number | null;
  plates: PlateSpec[];
  /** Fixe Kurzhantelgewichte pro Hand */
  dumbbellsKg: number[];
  kettlebellsKg: number[];
  /** true = Gewichtsschritte vom Nutzer bestätigt */
  confirmed: boolean;
}

export interface Baseline {
  trackKey: string;
  exerciseId: string;
  load: number;
  reps: number[];
  date: number;
  source: 'onboarding' | 'log_verified' | 'log_unverified';
}

export interface AthleteProfile {
  id: string;
  bodyweightKg: number | null;
  goals: { strength: number; hypertrophy: number; athletic: number };
  goalsConfirmed: boolean;
  experience: 'advanced';
  preferredExerciseIds: string[];
  /** Übungen, die nie automatisch entfernt werden dürfen */
  protectedExerciseIds: string[];
  excludedExerciseIds: string[];
  limitations: string[];
  preferredTrainingTime: string | null; // "06:30"
  defaultMinutes: number;
  activeEquipmentProfileId: string;
  structure: 'ppl' | 'fullbody';
}

/** Begründungscodes. Jede Engine-Entscheidung trägt mindestens einen. */
export type ReasonCode =
  // Satz-Ebene
  | 'SAFETY_SYMPTOM_STOP'
  | 'SAFETY_PAIN_STOP'
  | 'TECHNIQUE_REDUCE'
  | 'ON_TARGET_HOLD'
  | 'BELOW_TARGET_HOLD'
  | 'FATIGUE_NORMAL_EXTEND_REST'
  | 'FATIGUE_PERSISTENT_REDUCE'
  | 'FATIGUE_UNUSUAL_REDUCE'
  | 'BAD_DAY_REDUCE'
  | 'RIR_HIGH_RAISE_TARGET'
  | 'ABOVE_RANGE_HOLD'
  | 'INTRA_INCREASE'
  | 'INTRA_INCREASE_CAPPED'
  | 'EXERCISE_COMPLETE'
  | 'ASK_RIR'
  | 'TIME_CUT_SETS'
  | 'USER_OVERRIDE'
  // Einheit
  | 'PLAN_FITS'
  | 'PLAN_DROP_OPTIONAL'
  | 'PLAN_REDUCE_ACCESSORY_SETS'
  | 'PLAN_SUPERSET_ACCESSORIES'
  | 'PLAN_DROP_ACCESSORY'
  | 'PLAN_REDUCE_SECONDARY_SETS'
  | 'PLAN_DROP_SECONDARY'
  | 'PLAN_REDUCE_PRIMARY_SETS'
  | 'PLAN_QUICK_EMOM'
  | 'PLAN_BACKFILL'
  | 'PLAN_EQUIPMENT_SUBSTITUTE'
  | 'PLAN_EQUIPMENT_DROP'
  | 'PLAN_READINESS_LOW'
  | 'PLAN_REENTRY_AFTER_GAP'
  | 'PLAN_DELOAD'
  | 'PLAN_RECOVERY'
  // Progression zwischen Einheiten
  | 'PROG_BASELINE'
  | 'PROG_NO_DATA_CALIBRATE'
  | 'PROG_REPS_UP'
  | 'PROG_LOAD_UP'
  | 'PROG_CONFIRM_BEFORE_INCREASE'
  | 'PROG_STEP_TOO_LARGE_EXTEND_REPS'
  | 'PROG_HOLD_MISS'
  | 'PROG_LOAD_DOWN_REPEATED_MISS'
  | 'PROG_RECALIBRATE_UP'
  | 'PROG_PAIN_HOLD'
  | 'PROG_PARTIAL_HOLD'
  | 'PROG_VARIANT_UP'
  | 'PROG_NO_LOAD_STEP_EXTEND_REPS'
  | 'PROG_ADD_SET'
  | 'PROG_MANUAL_OVERRIDE'
  // Zyklus
  | 'CYCLE_NEXT_IN_ORDER'
  | 'CYCLE_REPEAT_INCOMPLETE'
  | 'CYCLE_SKIP_FATIGUED'
  | 'CYCLE_GAP_REENTRY'
  // Strategie
  | 'STRAT_PLATEAU_REVIEW'
  | 'STRAT_REST_TOO_SHORT'
  | 'STRAT_LOW_FREQUENCY_EXPOSURE'
  | 'STRAT_REGRESSION_DELOAD'
  | 'STRAT_SWITCH_FULLBODY'
  | 'STRAT_IMBALANCE_PUSH_PULL'
  | 'STRAT_LEGS_UNDERTRAINED'
  | 'STRAT_VARIATION_CHANGE'
  | 'STRAT_REP_RANGE_BLOCK'
  // EMOM
  | 'EMOM_ALL_HIT_ADD_REPS'
  | 'EMOM_ALL_HIT_ADD_ROUND'
  | 'EMOM_ALL_HIT_ADD_LOAD'
  | 'EMOM_EVEN_PACING'
  | 'EMOM_HOLD'
  | 'EMOM_REDUCE_TIME_LIMITED'
  | 'EMOM_SWITCH_LONGER_INTERVAL'
  | 'EMOM_STOP_BREATHING';

export interface CoachDecision {
  id: string;
  timestamp: number;
  level: 'set' | 'session' | 'cycle' | 'strategy';
  sessionId: string | null;
  context: Record<string, unknown>;
  input: Record<string, unknown>;
  recommendation: Record<string, unknown>;
  reasonCodes: ReasonCode[];
  message: string;
  ruleVersion: string;
  override: { at: number; value: Record<string, unknown>; note?: string } | null;
  outcome: Record<string, unknown> | null;
}
