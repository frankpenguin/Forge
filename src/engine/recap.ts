/**
 * Coach-Recap nach einer Einheit: was wurde gemacht, und was bedeutet das für das nächste Mal?
 * Rein regelbasiert (dieselbe Progressionslogik wie die Planung) – keine KI nötig.
 */
import type { EquipmentProfile, ExercisePrescription, SessionRecord, SetRecord } from './types';
import { getExercise, TEMPLATE_BY_ID, TEMPLATES, trackKeyOf, CYCLES } from './library';
import { exposures, type History } from './history';
import { nextTarget, summarize, type TrackTarget } from './progression';
import { chooseTemplate } from './cycle';

export interface RecapItem {
  exerciseId: string;
  trackKey: string;
  /** Leistung in dieser Einheit, z. B. "75 kg, 4/4/4/4" */
  done: string;
  next: TrackTarget;
}

export interface SessionRecap {
  items: RecapItem[];
  nextTemplateName: string | null;
  nextTemplateReason: string | null;
}

function prescriptionFor(session: SessionRecord | undefined, trackKey: string, setsDone: number): ExercisePrescription {
  const tpl = session?.templateId ? TEMPLATE_BY_ID.get(session.templateId) : undefined;
  const own = tpl?.exercises.find((p) => trackKeyOf(p.exerciseId, p.repMin, p.repMax) === trackKey);
  if (own) return own;
  const [id, range] = trackKey.split('@');
  const [lo, hi] = (range ?? '8-12').split('-').map(Number) as [number, number];
  const foreign = TEMPLATES.flatMap((t) => t.exercises).find((x) => trackKeyOf(x.exerciseId, x.repMin, x.repMax) === trackKey);
  // Geplante Übung dieser Einheit (z. B. Ersatzübung): Satzzahl und Rolle aus dem Plan, nicht aus einer fremden Vorlage.
  const planned = session?.planned.find((p) => p.trackKey === trackKey);
  if (planned) {
    const intent: ExercisePrescription['intent'] = hi <= 6 ? 'strength' : hi <= 12 ? 'hypertrophy' : 'endurance';
    const base = foreign ?? { exerciseId: id!, minSets: 1, restSec: 90, priority: 9, intent };
    const { load: _ignored, ...rest } = base as ExercisePrescription;
    return {
      ...rest, exerciseId: planned.exerciseId, repMin: lo, repMax: hi, sets: planned.sets, minSets: Math.min(base.minSets, planned.sets), role: planned.role,
      ...(planned.load != null ? { load: planned.load } : {}),
    };
  }
  if (foreign) return foreign;
  return { exerciseId: id!, sets: Math.max(2, setsDone), minSets: 1, repMin: lo, repMax: hi, restSec: 90, role: 'accessory', priority: 9, intent: hi <= 6 ? 'strength' : hi <= 12 ? 'hypertrophy' : 'endurance' };
}

export function sessionRecap(h: History, sessionId: string, equipment: EquipmentProfile | null, now: number, structure: keyof typeof CYCLES = 'ppl'): SessionRecap {
  const session = h.sessions.find((s) => s.id === sessionId);
  const work = h.sets.filter((s) => s.sessionId === sessionId && s.type === 'work').sort((a, b) => a.exerciseIndex - b.exerciseIndex || a.timestamp - b.timestamp);
  const tracks: string[] = [];
  for (const s of work) if (!tracks.includes(s.trackKey)) tracks.push(s.trackKey);
  const items: RecapItem[] = [];
  for (const tk of tracks) {
    const sets = work.filter((s) => s.trackKey === tk);
    const exerciseId = sets[0]!.exerciseId;
    const ex = getExercise(exerciseId);
    const pr = prescriptionFor(session, tk, sets.length);
    const [lo, hi] = tk.split('@')[1]!.split('-').map(Number) as [number, number];
    const next = nextTarget({ prescription: pr, history: h, equipment, exerciseId, repRange: [lo, hi] });
    const exp = exposures(h, tk).find((e) => e.sessionId === sessionId);
    items.push({ exerciseId, trackKey: tk, done: exp ? summarize(exp, ex) : `${sets.length} Sätze`, next });
  }
  let nextTemplateName: string | null = null;
  let nextTemplateReason: string | null = null;
  try {
    const c = chooseTemplate(h, session?.mode === 'vacation' ? 'vacation' : structure, now);
    nextTemplateName = TEMPLATE_BY_ID.get(c.templateId)?.name ?? null;
    nextTemplateReason = c.message;
  } catch {
    /* ohne Vorschau */
  }
  return { items, nextTemplateName, nextTemplateReason };
}

/** Progressionsspur für einen nachgetragenen Satz: bestehende Spur der Einheit, sonst Plan, sonst Standardbereich. */
export function trackKeyForAddedSet(session: SessionRecord | undefined, sessionSets: SetRecord[], exerciseId: string): string {
  const existing = sessionSets.find((s) => s.exerciseId === exerciseId && s.type === 'work');
  if (existing) return existing.trackKey;
  const planned = session?.planned.find((p) => p.exerciseId === exerciseId);
  if (planned) return planned.trackKey;
  const r = getExercise(exerciseId).defaultRepRange ?? [8, 12];
  return trackKeyOf(exerciseId, r[0], r[1]);
}
