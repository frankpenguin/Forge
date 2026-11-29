/**
 * App-Zustand (minimaler Store ohne Fremdbibliothek). UI-Komponenten abonnieren mit `useStore`.
 * Alle Schreibvorgänge laufen über das Repository (transaktional, seriell).
 */
import { useEffect, useState } from 'preact/hooks';
import type { AthleteProfile, EquipmentProfile, SessionMode } from '../engine/types';
import type { History } from '../engine/history';
import { emptyHistory } from '../engine/history';
import type { EmomPlan, EmomRoundResult } from '../engine/emom';
import { planSession, type SessionPlan } from '../engine/planner';
import { analyzeStrategy, type StrategyFinding } from '../engine/strategy';
import * as repo from '../data/repo';
import type { WorkoutEvent, WorkoutState } from '../workout/machine';
import { recomputeExercise, type ActionCtx } from '../workout/actions';
import type { Command } from '../voice/parser';
import { setSoundsOn, speak } from './audio';

export type Tab = 'today' | 'training' | 'progress' | 'coach';

export interface AppState {
  ready: boolean;
  onboarding: boolean;
  tab: Tab;
  profile: AthleteProfile | null;
  equipment: EquipmentProfile[];
  history: History;
  emomHistory: Map<string, { plan: EmomPlan; results: EmomRoundResult[] }>;
  workout: WorkoutState | null;
  /** zuletzt beendete Einheit (für Abschluss-Screen) */
  finished: WorkoutState | null;
  pendingVoice: Command | null;
  pendingQuestion: string | null;
  toast: string | null;
  findings: StrategyFinding[];
  dismissedFindings: string[];
  voiceOutput: boolean;
  soundsOn: boolean;
  persisted: boolean | null;
  lastBackupAt: number | null;
  updateReady: boolean;
  error: string | null;
}

let state: AppState = {
  ready: false,
  onboarding: false,
  tab: 'today',
  profile: null,
  equipment: [],
  history: emptyHistory(),
  emomHistory: new Map(),
  workout: null,
  finished: null,
  pendingVoice: null,
  pendingQuestion: null,
  toast: null,
  findings: [],
  dismissedFindings: [],
  voiceOutput: false,
  soundsOn: true,
  persisted: null,
  lastBackupAt: null,
  updateReady: false,
  error: null,
};
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}
export function setState(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
export function useStore(): AppState {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return state;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string, ms = 3500): void {
  setState({ toast: msg });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setState({ toast: null }), ms);
}

export const uid = (): string => (typeof globalThis.crypto?.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export function activeEquipment(s = state): EquipmentProfile | null {
  return s.equipment.find((e) => e.id === s.profile?.activeEquipmentProfileId) ?? s.equipment[0] ?? null;
}

export async function init(): Promise<void> {
  try {
    const [profile, equipment, history, emomHistory, workout, voiceOutput, lastBackupAt, dismissed] = await Promise.all([
      repo.getProfile(),
      repo.getEquipment(),
      repo.loadHistory(),
      repo.loadEmomHistory(),
      repo.recoverActiveSession(),
      repo.getMeta<boolean>('voiceOutput2'),
      repo.getMeta<number>('lastBackupAt'),
      repo.getMeta<string[]>('dismissedFindings'),
    ]);
    const soundsOn = (await repo.getMeta<boolean>('soundsOn')) ?? true;
    setSoundsOn(soundsOn);
    setState({ soundsOn });
    const persisted = typeof navigator.storage?.persisted === 'function' ? await navigator.storage.persisted().catch(() => null) : null;
    setState({
      ready: true,
      onboarding: !profile,
      profile: profile ?? null,
      equipment,
      history,
      emomHistory,
      workout,
      tab: workout ? 'training' : 'today',
      voiceOutput: voiceOutput ?? false,
      lastBackupAt: lastBackupAt ?? null,
      dismissedFindings: dismissed ?? [],
      persisted,
    });
    refreshFindings();
    if (workout) toast('Unterbrochenes Training wiederhergestellt. Alle bestätigten Sätze sind da.');
  } catch (e) {
    setState({ ready: true, error: `Datenbank konnte nicht geöffnet werden: ${(e as Error).message}` });
  }
}

export async function reloadData(): Promise<void> {
  const [profile, equipment, history, emomHistory] = await Promise.all([repo.getProfile(), repo.getEquipment(), repo.loadHistory(), repo.loadEmomHistory()]);
  setState({ profile: profile ?? null, equipment, history, emomHistory, onboarding: !profile });
  refreshFindings();
}

function refreshFindings(): void {
  if (!state.profile) return;
  const f = analyzeStrategy(state.history, state.profile, Date.now());
  setState({ findings: f });
}

export function actionCtx(): ActionCtx {
  const eq = activeEquipment();
  if (!eq) throw new Error('Kein Equipment-Profil');
  return { now: Date.now(), uid, bodyweightKg: state.history.bodyweightKg, equipment: eq, history: state.history };
}

export function makePlan(opts: { minutes: number; mode: SessionMode; templateId?: string | null; readiness?: number | null }): SessionPlan | null {
  const eq = activeEquipment();
  if (!state.profile || !eq) return null;
  return planSession({ now: Date.now(), history: state.history, profile: state.profile, equipment: eq, minutes: opts.minutes, mode: opts.mode, templateId: opts.templateId ?? null, readiness: opts.readiness ?? null, emomHistory: state.emomHistory });
}

/** Ereignisse persistieren, Zustand übernehmen, optional sprechen. */
export async function commit(events: WorkoutEvent[], say?: string): Promise<void> {
  if (!events.length) {
    if (say) announce(say);
    return;
  }
  if (committing) return; // Doppeltipp: zweite Eingabe verwerfen, solange die erste gespeichert wird
  committing = true;
  try {
    const { state: next, rejected } = await repo.dispatchDetailed(state.workout, events);
    const stale = rejected.find((e) => e.type === 'EXERCISE_STATE_SET');
    if (stale && stale.type === 'EXERCISE_STATE_SET' && next && (next.status === 'active' || next.status === 'paused')) {
      // Neuberechnung auf aktuellem Stand wiederholen
      const fresh = recomputeExercise(next, stale.exerciseIndex, actionCtx());
      if (fresh) {
        const r2 = await repo.dispatchDetailed(next, [fresh]);
        setState({ workout: r2.state });
      }
    }
    const lostSet = rejected.find((e) => e.type === 'SET_LOGGED' || e.type === 'EMOM_ROUND_LOGGED');
    if (lostSet) {
      setState({ workout: next && (next.status === 'active' || next.status === 'paused') ? next : null });
      toast(next && (next.status === 'active' || next.status === 'paused') ? 'Nicht gespeichert: Satz bereits erfasst oder Übung nicht mehr im Plan. Bitte prüfen.' : 'Nicht gespeichert: Training ist bereits beendet.', 5000);
      return;
    }
    const finishedNow = next && (next.status === 'completed' || next.status === 'partial' || next.status === 'abandoned');
    if (finishedNow) {
      setState({ workout: null, finished: next, tab: 'training' });
      await reloadData();
    } else setState({ workout: next });
    if (say) announce(say);
  } catch (e) {
    setState({ error: `Speichern fehlgeschlagen: ${(e as Error).message}. Eingabe bitte wiederholen.` });
  } finally {
    committing = false;
  }
}
let committing = false;

export function announce(text: string): void {
  if (!text) return;
  // Im Live-Training steht die Meldung bereits im Coach-Feld → keine doppelte Einblendung
  if (!(state.workout && state.tab === 'training')) toast(text, 5000);
  if (state.voiceOutput) speak(text);
}

export async function startWorkout(plan: SessionPlan, readiness: number | null): Promise<void> {
  const eq = activeEquipment();
  if (!eq) return;
  // Dauerhaften Speicher anfragen (iOS entscheidet heuristisch)
  if (typeof navigator.storage?.persist === 'function' && state.persisted !== true) {
    navigator.storage.persist().then((p) => setState({ persisted: p })).catch(() => undefined);
  }
  const ev: WorkoutEvent = { id: uid(), sessionId: uid(), at: Date.now(), type: 'SESSION_STARTED', plan, equipmentProfileId: eq.id, readiness };
  const next = await repo.dispatch(null, [ev]);
  setState({ workout: next, finished: null, tab: 'training' });
}

export async function setVoiceOutput(v: boolean): Promise<void> {
  setState({ voiceOutput: v });
  await repo.setMeta('voiceOutput2', v);
}

export async function setSounds(v: boolean): Promise<void> {
  setSoundsOn(v);
  setState({ soundsOn: v });
  await repo.setMeta('soundsOn', v);
}

export async function dismissFinding(key: string): Promise<void> {
  const d = [...state.dismissedFindings, key];
  setState({ dismissedFindings: d });
  await repo.setMeta('dismissedFindings', d);
}
