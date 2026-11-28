/**
 * Lastberechnung: erreichbare Gewichte, Rundung auf verfügbare Schritte,
 * Gesamtlast für Körpergewichtsübungen, geschätztes Maximalgewicht.
 */
import type { EquipmentProfile, Exercise, LoadType } from './types';

/** Rundung auf 0,01 kg gegen Gleitkommafehler. */
export const r2 = (x: number): number => Math.round(x * 100) / 100;

const MAX_COMBINATIONS_KG = 400;

/** Alle Summen, die sich aus einer Liste von Einzelgewichten bilden lassen (Teilmengen-Summen). */
function subsetSums(weights: number[], limit = MAX_COMBINATIONS_KG): number[] {
  // Arbeit in 0,25-kg-Einheiten, damit die Mengen exakt bleiben.
  const unit = 0.25;
  const maxU = Math.round(limit / unit);
  const reachable = new Uint8Array(maxU + 1);
  reachable[0] = 1;
  for (const w of weights) {
    const wu = Math.round(w / unit);
    if (wu <= 0) continue;
    for (let s = maxU - wu; s >= 0; s--) if (reachable[s]) reachable[s + wu] = 1;
  }
  const out: number[] = [];
  for (let s = 0; s <= maxU; s++) if (reachable[s]) out.push(r2(s * unit));
  return out;
}

function expandPlates(profile: EquipmentProfile): number[] {
  const list: number[] = [];
  for (const p of profile.plates) for (let i = 0; i < p.count; i++) list.push(p.kg);
  return list;
}

/**
 * Erreichbare Lasten (sortiert) für eine Übung mit einem Equipment-Profil.
 * Rückgabe `null` = keine bestätigten Gewichtsschritte bekannt → Fallback-Schritt verwenden.
 */
export function loadOptions(ex: Exercise, profile: EquipmentProfile | null): number[] | null {
  if (ex.loadType === 'bodyweight') return [0];
  if (!profile) return null;
  const plates = expandPlates(profile);
  switch (ex.loadType) {
    case 'external': {
      if (!ex.requires.includes('barbell')) {
        // z. B. Kurzhantel-Übung mit Gesamtgewicht → wie perHand behandeln
        return profile.dumbbellsKg.length ? [...profile.dumbbellsKg].sort((a, b) => a - b) : null;
      }
      if (profile.barbellKg == null || plates.length === 0) return null;
      // Scheiben werden paarweise geladen: jedes Paar als ein "Gewicht" von 2×kg
      const pairs: number[] = [];
      for (const p of profile.plates) for (let i = 0; i < Math.floor(p.count / 2); i++) pairs.push(p.kg * 2);
      return subsetSums(pairs).map((s) => r2(s + (profile.barbellKg ?? 0)));
    }
    case 'added': {
      // Dipgürtel mit Scheiben (saubere 1,25-kg-Raster); Kettlebells/Kurzhanteln nur ohne Scheiben
      const belt = profile.items.includes('dip_belt');
      if (belt && plates.length) return subsetSums(plates);
      const singles = [...(belt ? profile.kettlebellsKg : []), ...profile.dumbbellsKg];
      return [...new Set([0, ...singles])].sort((a, b) => a - b);
    }
    case 'perHand': {
      const opts = [...profile.dumbbellsKg, ...profile.kettlebellsKg];
      return opts.length ? [...new Set(opts)].sort((a, b) => a - b) : null;
    }
  }
}

/** Fallback-Schritt, wenn keine Gewichtsschritte bestätigt sind. */
export function fallbackStep(loadType: LoadType): number {
  switch (loadType) {
    case 'external':
      return 2.5;
    case 'added':
      return 2.5;
    case 'perHand':
      return 2;
    case 'bodyweight':
      return 0;
  }
}

/** Auf erreichbare Last runden. */
export function snap(target: number, opts: number[] | null, dir: 'down' | 'up' | 'nearest', step = 2.5): number {
  if (!opts || opts.length === 0) {
    if (step <= 0) return r2(target);
    const q = target / step;
    const v = dir === 'down' ? Math.floor(q + 1e-9) : dir === 'up' ? Math.ceil(q - 1e-9) : Math.round(q);
    return r2(Math.max(0, v * step));
  }
  if (dir === 'down') {
    let best = opts[0]!;
    for (const o of opts) if (o <= target + 1e-9) best = o;
    return best;
  }
  if (dir === 'up') {
    for (const o of opts) if (o >= target - 1e-9) return o;
    return opts[opts.length - 1]!;
  }
  let best = opts[0]!;
  for (const o of opts) if (Math.abs(o - target) < Math.abs(best - target) - 1e-9) best = o;
  return best;
}

export interface StepResult {
  load: number;
  /** relative Steigerung bezogen auf die Gesamtlast */
  relativeJump: number;
  tooLarge: boolean;
}

/**
 * Nächsthöhere sinnvolle Last. Bevorzugt den kleinsten erreichbaren Schritt,
 * der höchstens `preferredStep` beträgt; sonst den kleinsten verfügbaren.
 * `tooLarge` wenn der Sprung mehr als `maxRelative` der Gesamtlast ausmacht.
 */
export function stepUp(
  current: number,
  preferredStep: number,
  opts: number[] | null,
  totalLoadBase: number,
  maxRelative = 0.075,
  /** Faktor von Last-Delta zu Gesamtlast-Delta (Kurzhanteln pro Hand: 2) */
  deltaFactor = 1,
): StepResult | null {
  let next: number | null;
  if (!opts) {
    next = r2(current + (preferredStep > 0 ? preferredStep : 2.5));
  } else {
    const higher = opts.filter((o) => o > current + 1e-9);
    if (higher.length === 0) return null;
    const within = higher.filter((o) => o - current <= preferredStep + 1e-9);
    next = within.length ? within[within.length - 1]! : higher[0]!;
  }
  const base = Math.max(totalLoadBase, 1);
  const relativeJump = ((next - current) * deltaFactor) / base;
  return { load: next, relativeJump, tooLarge: relativeJump > maxRelative + 1e-9 };
}

/** Nächstniedrigere erreichbare Last (mindestens ein Schritt). */
export function stepDown(current: number, opts: number[] | null, step = 2.5): number {
  if (!opts) return r2(Math.max(0, current - step));
  const lower = opts.filter((o) => o < current - 1e-9);
  return lower.length ? lower[lower.length - 1]! : current;
}

/** Faktor Last → Gesamtlast-Delta */
export const deltaFactorOf = (loadType: LoadType): number => (loadType === 'perHand' ? 2 : 1);

/** Gesamtlast in kg, die tatsächlich bewegt wird (für Vergleiche und e1RM). */
export function totalLoad(ex: Pick<Exercise, 'loadType' | 'bodyweightFactor'>, load: number | null, bodyweightKg: number | null): number | null {
  switch (ex.loadType) {
    case 'external':
      return load;
    case 'perHand':
      return load == null ? null : load * 2;
    case 'added':
      if (bodyweightKg == null) return null;
      return r2(bodyweightKg * ex.bodyweightFactor + (load ?? 0));
    case 'bodyweight':
      if (bodyweightKg == null) return null;
      return r2(bodyweightKg * ex.bodyweightFactor);
  }
}

/** Gesamtlast zurück in die Semantik der Übung. */
export function fromTotalLoad(ex: Pick<Exercise, 'loadType' | 'bodyweightFactor'>, total: number, bodyweightKg: number | null): number | null {
  switch (ex.loadType) {
    case 'external':
      return total;
    case 'perHand':
      return total / 2;
    case 'added':
      if (bodyweightKg == null) return null;
      return total - bodyweightKg * ex.bodyweightFactor;
    case 'bodyweight':
      return 0;
  }
}

/**
 * Geschätztes Maximalgewicht (Epley) unter Einbezug der Wiederholungsreserve.
 * Fehlender RIR wird für die Schätzung konservativ als 0 behandelt (nicht gespeichert).
 * Nur für 1–12 Wiederholungen sinnvoll; darüber `null`.
 */
export function e1rm(total: number, reps: number, rir: number | null): number | null {
  const eff = reps + (rir ?? 0);
  if (reps < 1 || eff > 12) return null;
  if (eff === 1) return total;
  return r2(total * (1 + eff / 30));
}

/** Gesamtlast für eine Wiederholungszahl bei Ziel-RIR aus e1RM. */
export function loadForReps(e1: number, reps: number, rir: number): number {
  const eff = reps + rir;
  if (eff <= 1) return e1;
  return e1 / (1 + eff / 30);
}

/** Anzeige einer Last für Mensch und Sprachausgabe. */
export function formatLoad(loadType: LoadType, load: number | null): string {
  if (load == null) return 'Gewicht offen';
  const n = Number.isInteger(load) ? String(load) : String(load).replace('.', ',');
  switch (loadType) {
    case 'external':
      return `${n} kg`;
    case 'added':
      return load === 0 ? 'Körpergewicht' : `+${n} kg`;
    case 'perHand':
      return `2 × ${n} kg`;
    case 'bodyweight':
      return 'Körpergewicht';
  }
}

/** Sprechbare Form ("fünfundsiebzig Kilo" liest TTS aus "75 Kilo" korrekt). */
export function speakLoad(loadType: LoadType, load: number | null): string {
  if (load == null) return '';
  const n = Number.isInteger(load) ? String(load) : String(load).replace('.', ',');
  switch (loadType) {
    case 'external':
      return `${n} Kilo`;
    case 'added':
      return load === 0 ? 'ohne Zusatzgewicht' : `plus ${n} Kilo`;
    case 'perHand':
      return `${n} Kilo pro Hand`;
    case 'bodyweight':
      return 'Körpergewicht';
  }
}
