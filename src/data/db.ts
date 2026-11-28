/**
 * Lokale Datenbank (IndexedDB über Dexie). Versionierte Migrationen: jede Schemaänderung
 * erhält eine neue `version(n)` mit optionalem `upgrade`. Bestehende Versionen nie ändern.
 */
import Dexie, { type Table } from 'dexie';
import type { AthleteProfile, Baseline, CoachDecision, EquipmentProfile, SessionRecord, SetRecord, TrackOverride } from '../engine/types';
import type { WorkoutEvent } from '../workout/machine';
import type { EmomPlan, EmomRoundResult } from '../engine/emom';

export interface StoredEvent {
  id: string;
  sessionId: string;
  at: number;
  /** Reihenfolge innerhalb gleicher Zeitstempel */
  seq: number;
  event: WorkoutEvent;
}

export interface EmomRun {
  id: string; // sessionId
  key: string;
  at: number;
  plan: EmomPlan;
  results: EmomRoundResult[];
}

export interface BodyweightEntry {
  id: string;
  at: number;
  kg: number;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

export const SCHEMA_VERSION = 1;

export class ForgeDB extends Dexie {
  meta!: Table<MetaEntry, string>;
  profile!: Table<AthleteProfile, string>;
  equipment!: Table<EquipmentProfile, string>;
  sessions!: Table<SessionRecord, string>;
  sets!: Table<SetRecord, string>;
  events!: Table<StoredEvent, string>;
  decisions!: Table<CoachDecision, string>;
  baselines!: Table<Baseline, string>;
  overrides!: Table<TrackOverride & { id: string }, string>;
  emomRuns!: Table<EmomRun, string>;
  bodyweight!: Table<BodyweightEntry, string>;

  constructor(name = 'forge') {
    super(name);
    this.version(1).stores({
      meta: 'key',
      profile: 'id',
      equipment: 'id',
      sessions: 'id, startedAt, status',
      sets: 'id, sessionId, trackKey, exerciseId, timestamp, type',
      events: 'id, sessionId, [sessionId+at+seq]',
      decisions: 'id, sessionId, timestamp',
      baselines: 'trackKey',
      overrides: 'id, trackKey, at',
      emomRuns: 'id, key, at',
      bodyweight: 'id, at',
    });
  }
}

let instance: ForgeDB | null = null;
export function db(): ForgeDB {
  if (!instance) instance = new ForgeDB();
  return instance;
}
/** Für Tests: eigene Instanz setzen. */
export function setDb(d: ForgeDB | null): void {
  instance = d;
}
