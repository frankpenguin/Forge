/**
 * Backup (JSON, vollständig, mit Prüfsumme), CSV-Export für Analysen, Import (zusammenführen oder ersetzen).
 * Browserdaten sind nicht garantiert dauerhaft → Backup ist eine Kernfunktion.
 */
import { db, SCHEMA_VERSION } from './db';
import type { SetRecord, SessionRecord } from '../engine/types';
import { getExercise, EXERCISE_BY_ID } from '../engine/library';

export const BACKUP_FORMAT = 'forge-backup';
export const BACKUP_FORMAT_VERSION = 1;

const TABLES = ['meta', 'profile', 'equipment', 'sessions', 'sets', 'events', 'decisions', 'baselines', 'overrides', 'emomRuns', 'bodyweight'] as const;
type TableName = (typeof TABLES)[number];

export interface Backup {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  counts: Record<TableName, number>;
  data: Record<TableName, unknown[]>;
  checksum: string;
}

async function sha256(text: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Deterministische Serialisierung (sortierte Schlüssel) für stabile Prüfsummen. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

export async function exportBackup(now = Date.now()): Promise<Backup> {
  const d = db();
  const data = {} as Record<TableName, unknown[]>;
  await d.transaction('r', d.tables, async () => {
    for (const t of TABLES) data[t] = await d.table(t).toArray();
  });
  const counts = Object.fromEntries(TABLES.map((t) => [t, data[t].length])) as Record<TableName, number>;
  return { format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, schemaVersion: SCHEMA_VERSION, exportedAt: new Date(now).toISOString(), counts, data, checksum: await sha256(stable(data)) };
}

export interface ImportReport {
  ok: boolean;
  error?: string;
  added: number;
  skipped: number;
  conflicts: number;
}

const PK: Record<TableName, string> = { meta: 'key', profile: 'id', equipment: 'id', sessions: 'id', sets: 'id', events: 'id', decisions: 'id', baselines: 'trackKey', overrides: 'id', emomRuns: 'id', bodyweight: 'id' };

function validSet(s: unknown): s is SetRecord {
  const x = s as SetRecord;
  return !!x && typeof x.id === 'string' && typeof x.sessionId === 'string' && typeof x.exerciseId === 'string' && EXERCISE_BY_ID.has(x.exerciseId) && typeof x.timestamp === 'number';
}
function validSession(s: unknown): s is SessionRecord {
  const x = s as SessionRecord;
  return !!x && typeof x.id === 'string' && typeof x.startedAt === 'number' && Array.isArray(x.planned);
}

export async function importBackup(json: string, mode: 'merge' | 'replace'): Promise<ImportReport> {
  let b: Backup;
  try {
    b = JSON.parse(json) as Backup;
  } catch {
    return { ok: false, error: 'Datei ist kein gültiges JSON.', added: 0, skipped: 0, conflicts: 0 };
  }
  if (b.format !== BACKUP_FORMAT) return { ok: false, error: 'Keine FORGE-Sicherung.', added: 0, skipped: 0, conflicts: 0 };
  if (b.formatVersion > BACKUP_FORMAT_VERSION || b.schemaVersion > SCHEMA_VERSION) return { ok: false, error: 'Sicherung stammt aus einer neueren App-Version. Bitte App aktualisieren.', added: 0, skipped: 0, conflicts: 0 };
  if (!b.data || typeof b.data !== 'object' || TABLES.some((t) => b.data[t] != null && !Array.isArray(b.data[t]))) return { ok: false, error: 'Sicherung unvollständig oder beschädigt.', added: 0, skipped: 0, conflicts: 0 };
  if ((await sha256(stable(b.data))) !== b.checksum) return { ok: false, error: 'Prüfsumme stimmt nicht: Datei beschädigt oder verändert.', added: 0, skipped: 0, conflicts: 0 };
  const bad = (b.data.sets ?? []).filter((s) => !validSet(s)).length + (b.data.sessions ?? []).filter((s) => !validSession(s)).length;
  if (bad > 0) return { ok: false, error: `${bad} ungültige Datensätze. Import abgebrochen, nichts verändert.`, added: 0, skipped: 0, conflicts: 0 };

  const d = db();
  let added = 0;
  let skipped = 0;
  let conflicts = 0;
  await d.transaction('rw', d.tables, async () => {
    if (mode === 'replace') for (const t of d.tables) await t.clear();
    for (const t of TABLES) {
      const rows = (b.data[t] ?? []) as Record<string, unknown>[];
      if (!rows.length) continue;
      const table = d.table(t);
      if (mode === 'replace') {
        await table.bulkAdd(rows);
        added += rows.length;
        continue;
      }
      const keys = rows.map((r) => r[PK[t]] as string);
      const existing = await table.bulkGet(keys);
      const toAdd: Record<string, unknown>[] = [];
      rows.forEach((r, i) => {
        const ex = existing[i];
        if (!ex) toAdd.push(r);
        else if (stable(ex) === stable(r)) skipped++;
        else conflicts++; // vorhandene Daten haben Vorrang
      });
      if (toAdd.length) await table.bulkAdd(toAdd);
      added += toAdd.length;
    }
  });
  return { ok: true, added, skipped, conflicts };
}

const csvCell = (v: unknown): string => {
  if (v == null) return '';
  const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV (Semikolon, Dezimalkomma, UTF-8 mit BOM) – öffnet korrekt in Excel/Numbers (CH). */
export async function exportCsv(): Promise<string> {
  const d = db();
  const [sets, sessions] = await Promise.all([d.sets.orderBy('timestamp').toArray(), d.sessions.toArray()]);
  const sById = new Map(sessions.map((s) => [s.id, s]));
  const head = ['Datum', 'Zeit', 'Einheit', 'Modus', 'Status', 'Übung', 'Variante', 'Spur', 'Satz', 'Satztyp', 'Gewichtstyp', 'Gewicht_kg', 'Körpergewicht_kg', 'Ziel_Wdh', 'Wdh', 'Sekunden', 'RIR', 'Pause_s', 'Dropsatz_von', 'EMOM_Runde', 'Flags', 'Quelle', 'Datenqualität', 'Notiz'];
  const lines = [head.join(';')];
  for (const s of sets) {
    const sess = sById.get(s.sessionId);
    const ex = EXERCISE_BY_ID.has(s.exerciseId) ? getExercise(s.exerciseId) : null;
    const dt = new Date(s.timestamp);
    lines.push(
      [
        dt.toISOString().slice(0, 10), dt.toISOString().slice(11, 16), sess?.templateId ?? '', sess?.mode ?? '', sess?.status ?? '', ex?.name ?? s.exerciseId, ex?.variant ?? '', s.trackKey, s.setNumber, s.type, s.loadType, s.load, s.bodyweightKg, s.targetReps, s.reps, s.seconds, s.rir, s.restBeforeSec, s.parentSetId ?? '', s.emomRound, s.flags.join(','), s.source, s.quality, s.note ?? '',
      ].map(csvCell).join(';'),
    );
  }
  return '﻿' + lines.join('\r\n');
}
