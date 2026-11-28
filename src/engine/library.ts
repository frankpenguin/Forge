/**
 * Übungsbibliothek und initiale Trainings-Templates (aus dem Handoff V1.0).
 * Templates sind Ausgangswerte; die Engine passt Lasten und Ziele aus der Historie an.
 */
import type { Exercise, ExercisePrescription, WorkoutTemplate } from './types';

type ExDef = Omit<Exercise, 'cues' | 'alternatives' | 'emomSuitable' | 'needsRampUp' | 'secondary'> &
  Partial<Pick<Exercise, 'cues' | 'alternatives' | 'emomSuitable' | 'needsRampUp' | 'secondary'>>;

const ex = (d: ExDef): Exercise => ({
  cues: [],
  alternatives: [],
  emomSuitable: false,
  needsRampUp: false,
  secondary: [],
  ...d,
});

const BB = ['barbell', 'plates'] as const;

export const EXERCISES: Exercise[] = [
  // ---------- Push ----------
  ex({ id: 'bench_press', name: 'Bankdrücken', primary: ['chest'], secondary: ['triceps', 'front_delts'], pattern: 'horizontal_push', requires: [...BB, 'bench'], loadType: 'external', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0, category: 'compound', needsRampUp: true, alternatives: ['db_bench_press', 'pushup_deficit', 'pushup'], cues: ['Schulterblätter zurück und unten', 'Füsse fest, kontrolliert ablassen'] }),
  ex({ id: 'db_bench_press', name: 'Kurzhantel-Bankdrücken', primary: ['chest'], secondary: ['triceps', 'front_delts'], pattern: 'horizontal_push', requires: ['dumbbells', 'bench'], loadType: 'perHand', measure: 'reps', incrementKg: 2, bodyweightFactor: 0, category: 'compound', defaultRepRange: [6, 10], alternatives: ['pushup_deficit', 'pushup'] }),
  ex({ id: 'dips', name: 'Dips', variant: 'mit Zusatzgewicht', primary: ['chest', 'triceps'], secondary: ['front_delts'], pattern: 'vertical_push', requires: ['dip_station'], loadType: 'added', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0.92, category: 'compound', needsRampUp: true, emomSuitable: true, alternatives: ['ring_dips', 'pushup_deficit', 'diamond_pushup'], cues: ['Schultern weg von den Ohren', 'Tiefe kontrolliert, nicht federn'] }),
  ex({ id: 'ring_dips', name: 'Ring-Dips', primary: ['chest', 'triceps'], secondary: ['front_delts'], pattern: 'vertical_push', requires: ['rings'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.92, category: 'compound', emomSuitable: true, defaultRepRange: [5, 12], alternatives: ['pushup_deficit'] }),
  ex({ id: 'pike_pushup_elevated', name: 'Elevated Pike Push-ups', variant: 'Liegestützgriffe', primary: ['front_delts'], secondary: ['triceps', 'side_delts'], pattern: 'vertical_push', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.7, category: 'compound', emomSuitable: true, defaultRepRange: [6, 12], alternatives: ['pike_pushup'], harderVariant: 'handstand_pushup_wall', cues: ['Hüfte hoch, Kopf vor die Hände'] }),
  ex({ id: 'pike_pushup', name: 'Pike Push-ups', primary: ['front_delts'], secondary: ['triceps'], pattern: 'vertical_push', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.6, category: 'compound', emomSuitable: true, defaultRepRange: [8, 15], harderVariant: 'pike_pushup_elevated' }),
  ex({ id: 'handstand_pushup_wall', name: 'Handstand Push-ups an der Wand', primary: ['front_delts'], secondary: ['triceps', 'side_delts'], pattern: 'vertical_push', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.95, category: 'compound', defaultRepRange: [3, 8], alternatives: ['pike_pushup_elevated'] }),
  ex({ id: 'overhead_press', name: 'Schulterdrücken', variant: 'Langhantel', primary: ['front_delts'], secondary: ['triceps', 'side_delts'], pattern: 'vertical_push', requires: [...BB], loadType: 'external', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0, category: 'compound', needsRampUp: true, alternatives: ['db_shoulder_press', 'pike_pushup_elevated'] }),
  ex({ id: 'db_shoulder_press', name: 'Kurzhantel-Schulterdrücken', primary: ['front_delts'], secondary: ['triceps', 'side_delts'], pattern: 'vertical_push', requires: ['dumbbells'], loadType: 'perHand', measure: 'reps', incrementKg: 2, bodyweightFactor: 0, category: 'compound', defaultRepRange: [8, 12], alternatives: ['pike_pushup_elevated'] }),
  ex({ id: 'lateral_raise', name: 'Seitheben', primary: ['side_delts'], pattern: 'isolation_upper', requires: ['dumbbells'], loadType: 'perHand', measure: 'reps', incrementKg: 1, bodyweightFactor: 0, category: 'isolation', alternatives: ['lateral_raise_band'] }),
  ex({ id: 'lateral_raise_band', name: 'Seitheben mit Band', primary: ['side_delts'], pattern: 'isolation_upper', requires: ['bands'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0, category: 'isolation', defaultRepRange: [15, 25] }),
  ex({ id: 'overhead_triceps_ext', name: 'Überkopf-Trizepsstrecken', primary: ['triceps'], pattern: 'isolation_upper', requires: ['dumbbells'], loadType: 'perHand', measure: 'reps', incrementKg: 2, bodyweightFactor: 0, category: 'isolation', alternatives: ['triceps_band_ext', 'diamond_pushup'], cues: ['Eine Kurzhantel, beidhändig; Gewicht = diese Hantel'] }),
  ex({ id: 'triceps_band_ext', name: 'Trizepsstrecken mit Band', primary: ['triceps'], pattern: 'isolation_upper', requires: ['bands'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0, category: 'isolation', defaultRepRange: [15, 25] }),
  ex({ id: 'diamond_pushup', name: 'Diamond Push-ups', primary: ['triceps'], secondary: ['chest'], pattern: 'horizontal_push', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.64, category: 'compound', emomSuitable: true, defaultRepRange: [10, 20], alternatives: ['pushup'] }),
  ex({ id: 'pushup', name: 'Liegestütze', primary: ['chest'], secondary: ['triceps', 'front_delts'], pattern: 'horizontal_push', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.64, category: 'compound', emomSuitable: true, defaultRepRange: [12, 25], harderVariant: 'pushup_deficit' }),
  ex({ id: 'pushup_deficit', name: 'Defizit-Liegestütze', variant: 'Liegestützgriffe', primary: ['chest'], secondary: ['triceps', 'front_delts'], pattern: 'horizontal_push', requires: ['pushup_handles'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.66, category: 'compound', emomSuitable: true, defaultRepRange: [8, 15], alternatives: ['pushup'], harderVariant: 'ring_pushup' }),
  ex({ id: 'ring_pushup', name: 'Ring-Liegestütze', primary: ['chest'], secondary: ['triceps', 'front_delts'], pattern: 'horizontal_push', requires: ['rings'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.66, category: 'compound', emomSuitable: true, defaultRepRange: [8, 15], alternatives: ['pushup_deficit', 'pushup'] }),

  // ---------- Pull ----------
  ex({ id: 'pullup', name: 'Klimmzüge', variant: 'Obergriff', primary: ['lats'], secondary: ['biceps', 'upper_back'], pattern: 'vertical_pull', requires: ['pullup_bar'], loadType: 'added', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0.95, category: 'compound', needsRampUp: true, emomSuitable: true, alternatives: ['australian_pullup_fe', 'ring_row', 'band_row', 'table_row', 'towel_door_row'], cues: ['Aus dem toten Hang, Brust zur Stange'] }),
  ex({ id: 'chinup', name: 'Chin-ups', variant: 'Untergriff', primary: ['lats', 'biceps'], secondary: ['upper_back'], pattern: 'vertical_pull', requires: ['pullup_bar'], loadType: 'added', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0.95, category: 'compound', emomSuitable: true, alternatives: ['pullup', 'australian_pullup'] }),
  ex({ id: 'australian_pullup', name: 'Australian Pull-ups', primary: ['upper_back'], secondary: ['lats', 'biceps', 'rear_delts'], pattern: 'horizontal_pull', requires: ['low_bar'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.6, category: 'compound', emomSuitable: true, defaultRepRange: [10, 15], alternatives: ['ring_row', 'band_row', 'towel_door_row', 'table_row'], harderVariant: 'australian_pullup_fe', cues: ['Körper wie ein Brett, Brust zur Stange'] }),
  ex({ id: 'australian_pullup_fe', name: 'Australian Pull-ups', variant: 'Füsse erhöht', primary: ['upper_back'], secondary: ['lats', 'biceps', 'rear_delts'], pattern: 'horizontal_pull', requires: ['low_bar'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.7, category: 'compound', emomSuitable: true, defaultRepRange: [8, 12], alternatives: ['ring_row', 'australian_pullup', 'band_row', 'table_row', 'towel_door_row'] }),
  ex({ id: 'ring_row', name: 'Ring-Rudern', primary: ['upper_back'], secondary: ['lats', 'biceps', 'rear_delts'], pattern: 'horizontal_pull', requires: ['rings'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.65, category: 'compound', emomSuitable: true, defaultRepRange: [8, 15], alternatives: ['band_row', 'table_row', 'towel_door_row'] }),
  ex({ id: 'band_row', name: 'Rudern mit Band', primary: ['upper_back'], secondary: ['lats', 'biceps'], pattern: 'horizontal_pull', requires: ['bands'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0, category: 'compound', emomSuitable: true, defaultRepRange: [12, 20], alternatives: ['towel_door_row'] }),
  // Zug ohne Equipment (Urlaub nur mit Körpergewicht)
  ex({ id: 'table_row', name: 'Tischrudern', variant: 'unter stabilem Tisch', primary: ['upper_back'], secondary: ['lats', 'biceps', 'rear_delts'], pattern: 'horizontal_pull', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.6, category: 'compound', emomSuitable: true, defaultRepRange: [6, 15], alternatives: ['towel_door_row'], cues: ['Nur massiver Tisch, der nicht kippt; vorher mit vollem Gewicht testen', 'Körper gestreckt, Brust zur Tischkante'] }),
  ex({ id: 'towel_door_row', name: 'Handtuch-Rudern', variant: 'an geschlossener Tür', primary: ['upper_back'], secondary: ['lats', 'biceps', 'forearms'], pattern: 'horizontal_pull', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0.45, category: 'compound', emomSuitable: true, defaultRepRange: [10, 20], cues: ['Handtuch um beide Türklinken, Tür zur Seite der Klinke hin schliessen', 'Füsse näher zur Tür = schwerer'] }),
  ex({ id: 'prone_ytw', name: 'Y-T-W', variant: 'Bauchlage', primary: ['rear_delts'], secondary: ['upper_back'], pattern: 'isolation_upper', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0, category: 'isolation', defaultRepRange: [8, 15], cues: ['Je Buchstabe 2 s halten, Daumen nach oben'] }),
  ex({ id: 'barbell_row', name: 'Langhantelrudern', primary: ['upper_back', 'lats'], secondary: ['biceps', 'rear_delts', 'hamstrings'], pattern: 'horizontal_pull', requires: [...BB], loadType: 'external', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0, category: 'compound', needsRampUp: true, alternatives: ['db_row', 'australian_pullup_fe', 'band_row'] }),
  ex({ id: 'db_row', name: 'Kurzhantelrudern', variant: 'einarmig', primary: ['upper_back', 'lats'], secondary: ['biceps'], pattern: 'horizontal_pull', requires: ['dumbbells'], loadType: 'perHand', measure: 'repsPerSide', incrementKg: 2, bodyweightFactor: 0, category: 'compound', defaultRepRange: [8, 12], alternatives: ['australian_pullup_fe', 'band_row'] }),
  ex({ id: 'face_pull', name: 'Face Pulls', primary: ['rear_delts'], secondary: ['upper_back'], pattern: 'isolation_upper', requires: ['cable'], loadType: 'external', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0, category: 'isolation', alternatives: ['face_pull_band', 'band_pull_apart', 'prone_ytw'] }),
  ex({ id: 'face_pull_band', name: 'Face Pulls mit Band', primary: ['rear_delts'], secondary: ['upper_back'], pattern: 'isolation_upper', requires: ['bands'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0, category: 'isolation', defaultRepRange: [15, 25], alternatives: ['band_pull_apart', 'prone_ytw'] }),
  ex({ id: 'band_pull_apart', name: 'Band Pull-aparts', primary: ['rear_delts'], secondary: ['upper_back'], pattern: 'isolation_upper', requires: ['bands'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0, category: 'isolation', defaultRepRange: [15, 30], alternatives: ['prone_ytw'] }),
  ex({ id: 'biceps_curl', name: 'Bizepscurls', primary: ['biceps'], pattern: 'isolation_upper', requires: ['dumbbells'], loadType: 'perHand', measure: 'reps', incrementKg: 2, bodyweightFactor: 0, category: 'isolation', alternatives: ['band_curl'] }),
  ex({ id: 'hammer_curl', name: 'Hammercurls', primary: ['biceps', 'forearms'], pattern: 'isolation_upper', requires: ['dumbbells'], loadType: 'perHand', measure: 'reps', incrementKg: 2, bodyweightFactor: 0, category: 'isolation', alternatives: ['band_curl'] }),
  ex({ id: 'band_curl', name: 'Curls mit Band', primary: ['biceps'], pattern: 'isolation_upper', requires: ['bands'], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 0, category: 'isolation', defaultRepRange: [15, 25] }),

  // ---------- Legs ----------
  ex({ id: 'zercher_squat', name: 'Zercher Squats', primary: ['quads', 'glutes'], secondary: ['upper_back', 'core'], pattern: 'squat', requires: [...BB], loadType: 'external', measure: 'reps', incrementKg: 5, bodyweightFactor: 0, category: 'compound', needsRampUp: true, emomSuitable: true, alternatives: ['goblet_squat', 'bulgarian_split_squat_bw'], cues: ['Ellenbogen hoch, Oberkörper aufrecht'] }),
  ex({ id: 'goblet_squat', name: 'Goblet Squats', primary: ['quads', 'glutes'], secondary: ['core'], pattern: 'squat', requires: ['dumbbells'], loadType: 'external', measure: 'reps', incrementKg: 2, bodyweightFactor: 0, category: 'compound', emomSuitable: true, defaultRepRange: [8, 15], alternatives: ['bulgarian_split_squat_bw'] }),
  ex({ id: 'deadlift', name: 'Kreuzheben', variant: 'klassisch', primary: ['hamstrings', 'glutes'], secondary: ['upper_back', 'quads', 'forearms'], pattern: 'hinge', requires: [...BB], loadType: 'external', measure: 'reps', incrementKg: 5, bodyweightFactor: 0, category: 'compound', needsRampUp: true, alternatives: ['db_rdl', 'single_leg_rdl_bw'], cues: ['Stange nah am Körper, Rücken neutral'] }),
  ex({ id: 'rdl', name: 'Romanian Deadlifts', primary: ['hamstrings', 'glutes'], secondary: ['upper_back', 'forearms'], pattern: 'hinge', requires: [...BB], loadType: 'external', measure: 'reps', incrementKg: 2.5, bodyweightFactor: 0, category: 'compound', needsRampUp: true, emomSuitable: true, alternatives: ['db_rdl', 'single_leg_rdl_bw'] }),
  ex({ id: 'db_rdl', name: 'Kurzhantel-RDL', primary: ['hamstrings', 'glutes'], secondary: ['forearms'], pattern: 'hinge', requires: ['dumbbells'], loadType: 'perHand', measure: 'reps', incrementKg: 2, bodyweightFactor: 0, category: 'compound', emomSuitable: true, defaultRepRange: [8, 12], alternatives: ['single_leg_rdl_bw'] }),
  ex({ id: 'single_leg_rdl_bw', name: 'Einbeinige RDL', variant: 'Körpergewicht', primary: ['hamstrings', 'glutes'], secondary: ['core'], pattern: 'hinge', requires: [], loadType: 'bodyweight', measure: 'repsPerSide', incrementKg: 0, bodyweightFactor: 0.5, category: 'compound', defaultRepRange: [8, 15] }),
  ex({ id: 'reverse_lunge', name: 'Reverse Lunges', primary: ['quads', 'glutes'], secondary: ['hamstrings'], pattern: 'lunge', requires: ['dumbbells'], loadType: 'perHand', measure: 'repsPerSide', incrementKg: 2, bodyweightFactor: 0, category: 'compound', emomSuitable: true, alternatives: ['reverse_lunge_bw'] }),
  ex({ id: 'walking_lunge', name: 'Lunges', primary: ['quads', 'glutes'], secondary: ['hamstrings'], pattern: 'lunge', requires: ['dumbbells'], loadType: 'perHand', measure: 'repsPerSide', incrementKg: 2, bodyweightFactor: 0, category: 'compound', emomSuitable: true, defaultRepRange: [8, 12], alternatives: ['reverse_lunge_bw'] }),
  ex({ id: 'reverse_lunge_bw', name: 'Reverse Lunges', variant: 'Körpergewicht', primary: ['quads', 'glutes'], secondary: ['hamstrings'], pattern: 'lunge', requires: [], loadType: 'bodyweight', measure: 'repsPerSide', incrementKg: 0, bodyweightFactor: 0.8, category: 'compound', emomSuitable: true, defaultRepRange: [10, 20], harderVariant: 'bulgarian_split_squat_bw' }),
  ex({ id: 'bulgarian_split_squat', name: 'Bulgarian Split Squats', primary: ['quads', 'glutes'], secondary: ['hamstrings'], pattern: 'lunge', requires: ['dumbbells', 'bench'], loadType: 'perHand', measure: 'repsPerSide', incrementKg: 2, bodyweightFactor: 0, category: 'compound', alternatives: ['bulgarian_split_squat_bw'] }),
  ex({ id: 'bulgarian_split_squat_bw', name: 'Bulgarian Split Squats', variant: 'Körpergewicht', primary: ['quads', 'glutes'], secondary: ['hamstrings'], pattern: 'lunge', requires: [], loadType: 'bodyweight', measure: 'repsPerSide', incrementKg: 0, bodyweightFactor: 0.8, category: 'compound', emomSuitable: true, defaultRepRange: [8, 15], alternatives: ['reverse_lunge_bw'] }),
  ex({ id: 'calf_raise', name: 'Wadenheben', variant: 'einbeinig', primary: ['calves'], pattern: 'isolation_lower', requires: [], loadType: 'bodyweight', measure: 'repsPerSide', incrementKg: 0, bodyweightFactor: 1, category: 'isolation', defaultRepRange: [12, 20] }),
  ex({ id: 'farmer_walk', name: 'Farmer Walks', primary: ['forearms'], secondary: ['upper_back', 'core'], pattern: 'carry', requires: ['dumbbells'], loadType: 'perHand', measure: 'seconds', incrementKg: 2, bodyweightFactor: 0, category: 'carry', alternatives: ['hollow_hold'] }),
  ex({ id: 'jump_rope', name: 'Seilspringen', primary: ['conditioning'], secondary: ['calves'], pattern: 'conditioning', requires: ['jump_rope'], loadType: 'bodyweight', measure: 'seconds', incrementKg: 0, bodyweightFactor: 0, category: 'conditioning', alternatives: ['high_knees'] }),
  ex({ id: 'high_knees', name: 'Skippings', primary: ['conditioning'], pattern: 'conditioning', requires: [], loadType: 'bodyweight', measure: 'seconds', incrementKg: 0, bodyweightFactor: 0, category: 'conditioning', defaultRepRange: [30, 60] }),
  ex({ id: 'jump_squat', name: 'Jump Squats', primary: ['quads', 'glutes'], secondary: ['calves'], pattern: 'squat', requires: [], loadType: 'bodyweight', measure: 'reps', incrementKg: 0, bodyweightFactor: 1, category: 'conditioning', defaultRepRange: [5, 8], cues: ['Explosiv hoch, weich landen'] }),
  ex({ id: 'hollow_hold', name: 'Hollow Hold', primary: ['core'], pattern: 'isolation_lower', requires: [], loadType: 'bodyweight', measure: 'seconds', incrementKg: 0, bodyweightFactor: 0, category: 'isolation', defaultRepRange: [20, 45] }),
  ex({ id: 'mobility_flow', name: 'Mobility Flow', variant: 'Hüfte, Schultern, BWS', primary: ['core'], pattern: 'conditioning', requires: [], loadType: 'bodyweight', measure: 'seconds', incrementKg: 0, bodyweightFactor: 0, category: 'conditioning', defaultRepRange: [300, 600] }),
];

export const EXERCISE_BY_ID: ReadonlyMap<string, Exercise> = new Map(EXERCISES.map((e) => [e.id, e]));

export function getExercise(id: string): Exercise {
  const e = EXERCISE_BY_ID.get(id);
  if (!e) throw new Error(`Unbekannte Übung: ${id}`);
  return e;
}

export const trackKeyOf = (exerciseId: string, repMin: number, repMax: number): string => `${exerciseId}@${repMin}-${repMax}`;

type P = Partial<ExercisePrescription> & Pick<ExercisePrescription, 'exerciseId' | 'sets' | 'repMin' | 'repMax' | 'role' | 'priority'>;
const REST: Record<ExercisePrescription['intent'], number> = { strength: 180, hypertrophy: 120, endurance: 60, conditioning: 45 };
const p = (d: P): ExercisePrescription => {
  const intent = d.intent ?? (d.repMax <= 6 ? 'strength' : d.repMax <= 12 ? 'hypertrophy' : 'endurance');
  return {
    minSets: Math.max(1, d.sets - 1),
    intent,
    restSec: d.role === 'accessory' ? Math.min(REST[intent], 75) : REST[intent],
    ...d,
  };
};

export const TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'push_a', name: 'Push A', focus: 'Bankdrücken schwer, Dips Volumen', structure: 'ppl',
    exercises: [
      p({ exerciseId: 'bench_press', sets: 4, minSets: 3, repMin: 3, repMax: 5, load: 75, role: 'primary', priority: 1 }),
      p({ exerciseId: 'dips', sets: 4, minSets: 3, repMin: 8, repMax: 10, load: 20, role: 'secondary', priority: 2, restSec: 150 }),
      p({ exerciseId: 'pike_pushup_elevated', sets: 3, minSets: 2, repMin: 6, repMax: 10, role: 'accessory', priority: 3, restSec: 90 }),
      p({ exerciseId: 'lateral_raise', sets: 3, minSets: 2, repMin: 12, repMax: 20, role: 'accessory', priority: 4, pairGroup: 'push_a_iso', restSec: 60 }),
      p({ exerciseId: 'overhead_triceps_ext', sets: 2, minSets: 1, repMin: 10, repMax: 15, role: 'accessory', priority: 5, pairGroup: 'push_a_iso', restSec: 60 }),
    ],
  },
  {
    id: 'pull_a', name: 'Pull A', focus: 'Klimmzüge schwer', structure: 'ppl',
    exercises: [
      p({ exerciseId: 'pullup', sets: 4, minSets: 3, repMin: 3, repMax: 5, load: 7.5, role: 'primary', priority: 1 }),
      p({ exerciseId: 'barbell_row', sets: 3, minSets: 2, repMin: 6, repMax: 10, role: 'secondary', priority: 2 }),
      p({ exerciseId: 'australian_pullup', sets: 3, minSets: 2, repMin: 10, repMax: 15, role: 'accessory', priority: 3, restSec: 75 }),
      p({ exerciseId: 'face_pull', sets: 3, minSets: 2, repMin: 12, repMax: 20, role: 'accessory', priority: 4, pairGroup: 'pull_a_iso', restSec: 60 }),
      p({ exerciseId: 'biceps_curl', sets: 2, minSets: 1, repMin: 8, repMax: 12, role: 'accessory', priority: 5, pairGroup: 'pull_a_iso', restSec: 60 }),
    ],
  },
  {
    id: 'legs_a', name: 'Legs A', focus: 'Zercher Squats schwer', structure: 'ppl',
    exercises: [
      p({ exerciseId: 'zercher_squat', sets: 4, minSets: 3, repMin: 3, repMax: 5, load: 80, role: 'primary', priority: 1 }),
      p({ exerciseId: 'rdl', sets: 3, minSets: 2, repMin: 8, repMax: 10, load: 67.5, role: 'secondary', priority: 2 }),
      p({ exerciseId: 'reverse_lunge', sets: 3, minSets: 2, repMin: 8, repMax: 8, load: 10, role: 'accessory', priority: 3, restSec: 75, intent: 'hypertrophy' }),
      p({ exerciseId: 'farmer_walk', sets: 2, minSets: 1, repMin: 45, repMax: 45, role: 'accessory', priority: 4, restSec: 75, intent: 'endurance', pairGroup: 'legs_a_fin' }),
      p({ exerciseId: 'calf_raise', sets: 3, minSets: 2, repMin: 12, repMax: 20, role: 'accessory', priority: 5, restSec: 60, pairGroup: 'legs_a_fin' }),
    ],
  },
  {
    id: 'push_b', name: 'Push B', focus: 'Dips schwer, Bankdrücken Volumen', structure: 'ppl',
    exercises: [
      p({ exerciseId: 'dips', sets: 4, minSets: 3, repMin: 4, repMax: 6, load: 25, role: 'primary', priority: 1 }),
      p({ exerciseId: 'bench_press', sets: 3, minSets: 2, repMin: 8, repMax: 10, load: 62.5, role: 'secondary', priority: 2 }),
      p({ exerciseId: 'overhead_press', sets: 3, minSets: 2, repMin: 8, repMax: 12, role: 'secondary', priority: 3 }),
      p({ exerciseId: 'lateral_raise', sets: 3, minSets: 2, repMin: 12, repMax: 20, role: 'accessory', priority: 4, pairGroup: 'push_b_iso', restSec: 60 }),
      p({ exerciseId: 'diamond_pushup', sets: 2, minSets: 1, repMin: 10, repMax: 15, role: 'accessory', priority: 5, pairGroup: 'push_b_iso', restSec: 60 }),
    ],
  },
  {
    id: 'pull_b', name: 'Pull B', focus: 'Rücken Muskelaufbau', structure: 'ppl',
    exercises: [
      p({ exerciseId: 'pullup', sets: 4, minSets: 3, repMin: 6, repMax: 10, load: 0, role: 'primary', priority: 1, intent: 'hypertrophy', restSec: 150 }),
      p({ exerciseId: 'australian_pullup_fe', sets: 4, minSets: 3, repMin: 8, repMax: 12, role: 'secondary', priority: 2, restSec: 90 }),
      p({ exerciseId: 'face_pull', sets: 3, minSets: 2, repMin: 12, repMax: 20, role: 'accessory', priority: 3, pairGroup: 'pull_b_iso', restSec: 60 }),
      p({ exerciseId: 'hammer_curl', sets: 2, minSets: 1, repMin: 10, repMax: 15, role: 'accessory', priority: 4, pairGroup: 'pull_b_iso', restSec: 60 }),
      p({ exerciseId: 'chinup', sets: 2, minSets: 1, repMin: 8, repMax: 10, load: 0, role: 'accessory', priority: 5, optional: true, restSec: 90 }),
    ],
  },
  {
    id: 'legs_b', name: 'Legs B', focus: 'Kreuzheben schwer', structure: 'ppl',
    exercises: [
      p({ exerciseId: 'deadlift', sets: 3, minSets: 2, repMin: 3, repMax: 5, load: 102.5, role: 'primary', priority: 1, restSec: 210 }),
      p({ exerciseId: 'zercher_squat', sets: 3, minSets: 2, repMin: 8, repMax: 10, load: 62.5, role: 'secondary', priority: 2 }),
      p({ exerciseId: 'bulgarian_split_squat', sets: 3, minSets: 2, repMin: 8, repMax: 8, role: 'accessory', priority: 3, restSec: 75, intent: 'hypertrophy' }),
      p({ exerciseId: 'jump_rope', sets: 3, minSets: 2, repMin: 60, repMax: 60, role: 'accessory', priority: 4, restSec: 60, intent: 'conditioning', pairGroup: 'legs_b_fin' }),
      p({ exerciseId: 'calf_raise', sets: 3, minSets: 2, repMin: 12, repMax: 20, role: 'accessory', priority: 5, restSec: 60, pairGroup: 'legs_b_fin' }),
    ],
  },
  // ---------- Ganzkörper (bei 2–3 Einheiten pro Woche) ----------
  {
    id: 'fb_a', name: 'Ganzkörper A', focus: 'Bankdrücken und Klimmzüge schwer', structure: 'fullbody',
    exercises: [
      p({ exerciseId: 'bench_press', sets: 4, minSets: 3, repMin: 3, repMax: 5, load: 75, role: 'primary', priority: 1 }),
      p({ exerciseId: 'pullup', sets: 4, minSets: 3, repMin: 3, repMax: 5, load: 7.5, role: 'primary', priority: 2 }),
      p({ exerciseId: 'zercher_squat', sets: 3, minSets: 2, repMin: 8, repMax: 10, load: 62.5, role: 'secondary', priority: 3 }),
      p({ exerciseId: 'australian_pullup', sets: 3, minSets: 2, repMin: 10, repMax: 15, role: 'accessory', priority: 4, restSec: 75 }),
      p({ exerciseId: 'calf_raise', sets: 2, minSets: 1, repMin: 12, repMax: 20, role: 'accessory', priority: 5, restSec: 60 }),
    ],
  },
  {
    id: 'fb_b', name: 'Ganzkörper B', focus: 'Kreuzheben und Dips schwer', structure: 'fullbody',
    exercises: [
      p({ exerciseId: 'deadlift', sets: 3, minSets: 2, repMin: 3, repMax: 5, load: 102.5, role: 'primary', priority: 1, restSec: 210 }),
      p({ exerciseId: 'dips', sets: 4, minSets: 3, repMin: 4, repMax: 6, load: 25, role: 'primary', priority: 2 }),
      p({ exerciseId: 'barbell_row', sets: 3, minSets: 2, repMin: 6, repMax: 10, role: 'secondary', priority: 3 }),
      p({ exerciseId: 'bulgarian_split_squat', sets: 2, minSets: 1, repMin: 8, repMax: 8, role: 'accessory', priority: 4, intent: 'hypertrophy', restSec: 75 }),
      p({ exerciseId: 'face_pull', sets: 2, minSets: 1, repMin: 12, repMax: 20, role: 'accessory', priority: 5, restSec: 60 }),
    ],
  },
  {
    id: 'fb_c', name: 'Ganzkörper C', focus: 'Zercher schwer, Oberkörper Volumen', structure: 'fullbody',
    exercises: [
      p({ exerciseId: 'zercher_squat', sets: 4, minSets: 3, repMin: 3, repMax: 5, load: 80, role: 'primary', priority: 1 }),
      p({ exerciseId: 'pullup', sets: 3, minSets: 2, repMin: 6, repMax: 10, load: 0, role: 'secondary', priority: 2, intent: 'hypertrophy' }),
      p({ exerciseId: 'bench_press', sets: 3, minSets: 2, repMin: 8, repMax: 10, load: 62.5, role: 'secondary', priority: 3 }),
      p({ exerciseId: 'rdl', sets: 3, minSets: 2, repMin: 8, repMax: 10, load: 67.5, role: 'secondary', priority: 4 }),
      p({ exerciseId: 'australian_pullup_fe', sets: 3, minSets: 2, repMin: 8, repMax: 12, role: 'accessory', priority: 5, restSec: 75 }),
    ],
  },
  // ---------- Urlaub (nur Körpergewicht + bestätigtes Equipment) ----------
  {
    id: 'vac_upper', name: 'Urlaub Oberkörper', focus: 'Muskelerhalt Oberkörper, Calisthenics', structure: 'vacation',
    exercises: [
      p({ exerciseId: 'pullup', sets: 4, minSets: 3, repMin: 5, repMax: 10, load: 0, role: 'primary', priority: 1, intent: 'hypertrophy', restSec: 120 }),
      p({ exerciseId: 'pushup_deficit', sets: 4, minSets: 3, repMin: 8, repMax: 15, role: 'primary', priority: 2, restSec: 90 }),
      p({ exerciseId: 'pike_pushup_elevated', sets: 3, minSets: 2, repMin: 6, repMax: 12, role: 'secondary', priority: 3, restSec: 90 }),
      p({ exerciseId: 'australian_pullup', sets: 3, minSets: 2, repMin: 10, repMax: 15, role: 'secondary', priority: 4, restSec: 75 }),
      p({ exerciseId: 'diamond_pushup', sets: 2, minSets: 1, repMin: 10, repMax: 20, role: 'accessory', priority: 5, restSec: 60, pairGroup: 'vac_up_iso' }),
      p({ exerciseId: 'prone_ytw', sets: 2, minSets: 1, repMin: 8, repMax: 15, role: 'accessory', priority: 6, restSec: 45, pairGroup: 'vac_up_iso' }),
      p({ exerciseId: 'mobility_flow', sets: 1, minSets: 1, repMin: 300, repMax: 300, role: 'accessory', priority: 7, restSec: 0, intent: 'conditioning', optional: true }),
    ],
  },
  {
    id: 'vac_lower', name: 'Urlaub Beine & Athletik', focus: 'Beine einbeinig, Explosivität, Rumpf', structure: 'vacation',
    exercises: [
      p({ exerciseId: 'bulgarian_split_squat_bw', sets: 4, minSets: 3, repMin: 8, repMax: 15, role: 'primary', priority: 1, restSec: 90 }),
      p({ exerciseId: 'single_leg_rdl_bw', sets: 3, minSets: 2, repMin: 8, repMax: 15, role: 'secondary', priority: 2, restSec: 75 }),
      p({ exerciseId: 'jump_squat', sets: 3, minSets: 2, repMin: 5, repMax: 8, role: 'secondary', priority: 3, restSec: 90, intent: 'conditioning', optional: true }),
      p({ exerciseId: 'calf_raise', sets: 3, minSets: 2, repMin: 12, repMax: 20, role: 'accessory', priority: 4, restSec: 60, pairGroup: 'vac_lo_fin' }),
      p({ exerciseId: 'hollow_hold', sets: 3, minSets: 2, repMin: 20, repMax: 45, role: 'accessory', priority: 5, restSec: 60, intent: 'endurance', pairGroup: 'vac_lo_fin' }),
      p({ exerciseId: 'jump_rope', sets: 3, minSets: 2, repMin: 60, repMax: 60, role: 'accessory', priority: 6, restSec: 60, intent: 'conditioning' }),
    ],
  },
];

export const TEMPLATE_BY_ID: ReadonlyMap<string, WorkoutTemplate> = new Map(TEMPLATES.map((t) => [t.id, t]));

export const CYCLES: Record<'ppl' | 'fullbody' | 'vacation', string[]> = {
  ppl: ['push_a', 'pull_a', 'legs_a', 'push_b', 'pull_b', 'legs_b'],
  fullbody: ['fb_a', 'fb_b', 'fb_c'],
  vacation: ['vac_upper', 'vac_lower'],
};
