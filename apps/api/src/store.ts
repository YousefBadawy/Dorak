import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createDemoState, type ClinicState, type Command } from '@dorak/core';

/**
 * Persistence: the evening's state as one JSON row per clinic (fast to load, easy to inspect)
 * plus an append-only command log, so any evening can be replayed and audited.
 */
export const openStore = (file: string) => {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS clinic_state (clinic_id TEXT PRIMARY KEY, json TEXT NOT NULL, version INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS command_log (id INTEGER PRIMARY KEY AUTOINCREMENT, clinic_id TEXT NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL, command TEXT NOT NULL, ok INTEGER NOT NULL, error TEXT);
    CREATE TABLE IF NOT EXISTS delivery_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, phone TEXT NOT NULL, channel TEXT NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL, error TEXT);
  `);
  const getState = db.prepare('SELECT json FROM clinic_state WHERE clinic_id = ?');
  const putState = db.prepare(
    'INSERT INTO clinic_state (clinic_id, json, version, updated_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(clinic_id) DO UPDATE SET json = excluded.json, version = excluded.version, updated_at = excluded.updated_at',
  );
  const logCmd = db.prepare('INSERT INTO command_log (clinic_id, at, actor, command, ok, error) VALUES (?, ?, ?, ?, ?, ?)');
  const logDelivery = db.prepare('INSERT INTO delivery_log (at, phone, channel, text, status, error) VALUES (?, ?, ?, ?, ?, ?)');

  return {
    load: (clinicId: string): ClinicState => {
      const row = getState.get(clinicId) as { json: string } | undefined;
      if (row) return JSON.parse(row.json) as ClinicState;
      const fresh = createDemoState(Date.now());
      putState.run(fresh.clinic.id, JSON.stringify(fresh), fresh.version, Date.now());
      return fresh;
    },
    save: (s: ClinicState) => {
      putState.run(s.clinic.id, JSON.stringify(s), s.version, Date.now());
    },
    reset: (): ClinicState => {
      const fresh = createDemoState(Date.now());
      putState.run(fresh.clinic.id, JSON.stringify(fresh), fresh.version, Date.now());
      return fresh;
    },
    logCommand: (clinicId: string, actor: string, cmd: Command, ok: boolean, error?: string) => {
      logCmd.run(clinicId, Date.now(), actor, JSON.stringify(cmd), ok ? 1 : 0, error ?? null);
    },
    logDelivery: (phone: string, channel: string, text: string, status: 'sent' | 'failed', error?: string) => {
      logDelivery.run(Date.now(), phone, channel, text, status, error ?? null);
    },
  };
};
