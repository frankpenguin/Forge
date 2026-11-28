/**
 * Ebene D – Langfristige Auswertung. Erzeugt ausschliesslich Empfehlungen,
 * die der Nutzer bestätigen muss. Keine automatischen Planwechsel.
 *
 * Entscheidungstabelle STRAT (PRD §8.5)
 *  D1 Plateau (nur Haupt-/Sekundärübungen): ≥ 4 vergleichbare Ausführungen, die letzten 3 ohne neuen Bestwert (> +0,5 %)  STRAT_PLATEAU_REVIEW
 *     Prüfreihenfolge: a) Pausen ≥ 30 s kürzer als geplant → Pausen einhalten     STRAT_REST_TOO_SHORT
 *                      b) Median-Abstand > 10 Tage → Frequenz erhöhen              STRAT_LOW_FREQUENCY_EXPOSURE
 *                      c) Leistung > 5 % unter Bestwert → Entlastung              STRAT_REGRESSION_DELOAD
 *                      d) sonst → 4 Ausführungen anderer Wiederholungsbereich    STRAT_REP_RANGE_BLOCK
 *  D2 Rückgang > 5 % auf ≥ 2 Hauptübungen gleichzeitig → Entlastungswoche          STRAT_REGRESSION_DELOAD
 *  D3 ≥ 21 Tage Daten und < 3 Einheiten/Woche bei PPL → Ganzkörper prüfen          STRAT_SWITCH_FULLBODY
 *  D4 28 Tage: Zug-Sätze < 80 % der Druck-Sätze                                    STRAT_IMBALANCE_PUSH_PULL
 *  D5 28 Tage: Bein-Sätze < 50 % des Oberkörper-Mittels                            STRAT_LEGS_UNDERTRAINED
 */
import type { AthleteProfile, Muscle, ReasonCode } from './types';
import { TEMPLATES, getExercise } from './library';
import { exposures, finishedSessions, hardSetsByMuscle, type Exposure, type History } from './history';
import { e1rm, totalLoad } from './units';

export interface StrategyFinding {
  reasonCodes: ReasonCode[];
  trackKey: string | null;
  title: string;
  message: string;
  requiresConfirmation: true;
}

const DAY = 86_400_000;

/** Leistungswert einer Ausführung: bestes geschätztes Maximum, sonst Last·1000 + Wdh. */
export function exposureScore(e: Exposure, bw: number | null): number {
  const ex = getExercise(e.exerciseId);
  let best = -Infinity;
  for (const s of e.allWorkSets) {
    if (s.reps == null) continue;
    const t = totalLoad(ex, s.load, s.bodyweightKg ?? bw);
    const v = t != null && t > 0 ? e1rm(t, s.reps, s.rir) : null;
    best = Math.max(best, v ?? (s.load ?? 0) * 1000 + s.reps);
  }
  // Volumen als Tiebreaker bei gleichem Bestsatz
  const vol = e.sets.reduce((a, s) => a + (s.reps ?? 0), 0);
  return best + vol * 0.001;
}

/**
 * Neuer Bestwert gegenüber allen früheren Ausführungen: höheres geschätztes Maximum (> +0,5 %),
 * höhere Arbeitslast oder mehr Wiederholungen bei gleicher Höchstlast.
 */
function isNewBest(r: Exposure, rScore: number, earlier: Exposure[], earlierScores: number[]): boolean {
  if (earlier.length === 0) return true;
  const volOf = (e: Exposure) => e.sets.reduce((a, s) => a + (s.reps ?? s.seconds ?? 0), 0);
  const bestScore = Math.max(...earlier.map((e, i) => earlierScores[i]! - volOf(e) * 0.001));
  const maxLoad = Math.max(...earlier.map((e) => e.workLoad ?? 0));
  const volAtMax = Math.max(...earlier.filter((e) => (e.workLoad ?? 0) === maxLoad).map((e) => e.sets.reduce((a, s) => a + (s.reps ?? s.seconds ?? 0), 0)));
  const rLoad = r.workLoad ?? 0;
  const rVol = volOf(r);
  return rScore - rVol * 0.001 > bestScore * 1.005 || rLoad > maxLoad || (rLoad === maxLoad && rVol > volAtMax);
}

/** Spur ist in einem Template Haupt- oder Sekundärübung und wiederholungsbasiert. */
export function isCoreTrack(trackKey: string): boolean {
  const [id, range] = trackKey.split('@');
  if (!id || getExercise(id).measure === 'seconds') return false;
  return TEMPLATES.some((t) => t.exercises.some((p) => p.exerciseId === id && `${p.repMin}-${p.repMax}` === range && p.role !== 'accessory'));
}

function trackRest(trackKey: string): number | null {
  const [id, range] = trackKey.split('@');
  for (const t of TEMPLATES) for (const p of t.exercises) if (p.exerciseId === id && `${p.repMin}-${p.repMax}` === range) return p.restSec;
  return null;
}

export function analyzeStrategy(h: History, profile: AthleteProfile, now: number): StrategyFinding[] {
  const out: StrategyFinding[] = [];
  const tracks = new Set<string>();
  for (const s of h.sets) if (s.type === 'work') tracks.add(s.trackKey);
  const regressing: string[] = [];

  for (const tk of tracks) {
    // Plateau-Prüfung nur für Haupt- und Sekundärübungen (Zubehör/Kondition erzeugt sonst Rauschen)
    if (!isCoreTrack(tk)) continue;
    const exps = exposures(h, tk).filter((e) => e.source === 'history');
    if (exps.length < 2) continue;
    const ex = getExercise(exps[0]!.exerciseId);
    const scores = exps.map((e) => exposureScore(e, h.bodyweightKg)); // neueste zuerst
    const bestEver = Math.max(...scores);
    // D2-Kandidat
    if (exps.length >= 3 && scores[0]! < bestEver * 0.95 && scores[1]! < bestEver * 0.95) regressing.push(tk);
    if (exps.length < 4) continue;
    if (exps.slice(0, 3).some((r, i) => isNewBest(r, scores[i]!, exps.slice(i + 1), scores.slice(i + 1)))) continue;
    // Plateau
    const codes: ReasonCode[] = ['STRAT_PLATEAU_REVIEW'];
    const msgs: string[] = [`${ex.name}: ${3} vergleichbare Einheiten ohne neuen Bestwert.`];
    const planned = trackRest(tk);
    const rests = exps.slice(0, 3).flatMap((e) => e.allWorkSets.map((s) => s.restBeforeSec).filter((r): r is number => r != null));
    const avgRest = rests.length ? rests.reduce((a, b) => a + b, 0) / rests.length : null;
    const gaps = exps.slice(0, 4).map((e, i, a) => (i < a.length - 1 ? (e.date - a[i + 1]!.date) / DAY : null)).filter((x): x is number => x != null).sort((a, b) => a - b);
    const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)]! : null;
    if (planned != null && avgRest != null && avgRest < planned - 30) {
      codes.push('STRAT_REST_TOO_SHORT');
      msgs.push(`Pausen im Schnitt ${Math.round(avgRest)} s statt ${planned} s: zuerst Pausen einhalten.`);
    } else if (medianGap != null && medianGap > 10) {
      codes.push('STRAT_LOW_FREQUENCY_EXPOSURE');
      msgs.push(`Übung nur alle ${Math.round(medianGap)} Tage: Frequenz erhöhen (z. B. Ganzkörper).`);
    } else if (scores[0]! < bestEver * 0.95) {
      codes.push('STRAT_REGRESSION_DELOAD');
      msgs.push('Leistung über 5 % unter Bestwert: eine Entlastungswoche einplanen.');
    } else {
      codes.push('STRAT_REP_RANGE_BLOCK');
      msgs.push('Vorschlag: für 4 Einheiten anderer Wiederholungsbereich (z. B. 5 × 3 schwerer oder 3 × 6–8), danach zurück.');
    }
    out.push({ reasonCodes: codes, trackKey: tk, title: `Plateau ${ex.name}`, message: msgs.join(' '), requiresConfirmation: true });
  }

  // D2
  const primaryTracks = regressing.filter((tk) => TEMPLATES.some((t) => t.exercises.some((p) => p.role === 'primary' && `${p.exerciseId}@${p.repMin}-${p.repMax}` === tk)));
  if (primaryTracks.length >= 2) {
    out.push({ reasonCodes: ['STRAT_REGRESSION_DELOAD'], trackKey: null, title: 'Entlastung empfohlen', message: `Leistung auf ${primaryTracks.length} Hauptübungen gleichzeitig rückläufig: eine Woche Entlastung (halbes Volumen, 10 % leichter).`, requiresConfirmation: true });
  }

  // D3
  const sessions = finishedSessions(h);
  if (sessions.length) {
    const first = sessions[sessions.length - 1]!.startedAt;
    const spanDays = (now - first) / DAY;
    if (spanDays >= 21 && profile.structure === 'ppl') {
      const last21 = sessions.filter((s) => s.startedAt >= now - 21 * DAY).length;
      const perWeek = last21 / 3;
      if (perWeek < 3) {
        out.push({ reasonCodes: ['STRAT_SWITCH_FULLBODY'], trackKey: null, title: 'Ganzkörper prüfen', message: `Zuletzt ${perWeek.toFixed(1).replace('.', ',')} Einheiten pro Woche. Mit dem 6er-Zyklus wird jede Muskelgruppe seltener als einmal pro Woche trainiert. Vorschlag: Ganzkörper A/B/C.`, requiresConfirmation: true });
      }
    }
  }

  // D4 / D5
  if (sessions.filter((s) => s.startedAt >= now - 28 * DAY).length >= 6) {
    const m = hardSetsByMuscle(h, now - 28 * DAY, now);
    const sum = (ms: Muscle[]) => ms.reduce((a, x) => a + (m.get(x) ?? 0), 0);
    const push = sum(['chest', 'front_delts', 'triceps']);
    const pull = sum(['lats', 'upper_back', 'rear_delts', 'biceps']);
    const legs = sum(['quads', 'hamstrings', 'glutes']);
    if (push > 0 && pull < push * 0.8) {
      out.push({ reasonCodes: ['STRAT_IMBALANCE_PUSH_PULL'], trackKey: null, title: 'Zug unterrepräsentiert', message: `Letzte 28 Tage: ${Math.round(pull)} Zug- vs. ${Math.round(push)} Drucksätze. Mehr Zugvolumen (z. B. Australian Pull-ups) einplanen.`, requiresConfirmation: true });
    }
    if ((push + pull) > 0 && legs < ((push + pull) / 2) * 0.5) {
      out.push({ reasonCodes: ['STRAT_LEGS_UNDERTRAINED'], trackKey: null, title: 'Beine unterrepräsentiert', message: `Letzte 28 Tage: ${Math.round(legs)} Beinsätze. Beineinheiten nicht überspringen oder in Ganzkörper integrieren.`, requiresConfirmation: true });
    }
  }
  return out;
}
