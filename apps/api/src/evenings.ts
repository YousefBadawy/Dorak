import { randomBytes } from 'node:crypto';
import {
  addDays, apply, createEvening, dayKey, rangesFor, type ClinicState, type Command, type Entry, type Notice, type Profile, type Result,
} from '@dorak/core';
import type { Db } from './db/client';
import { isUuid, makeRepos, type ClinicRecord, type Repos } from './db/repos';
import { normalizePhone } from './auth/phone';

const MIN = 60_000;
/** Real cases of one reason before its median replaces the engine's running average. */
const ENOUGH_CASES = 10;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export class EveningError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}
class Conflict extends Error {}

/**
 * The clinic day ("evening") a moment belongs to. A session that runs past midnight still
 * belongs to the day it started, so at 00:30 the current evening can be yesterday's.
 */
export const currentDay = (cfg: ClinicRecord, now: number): string => {
  const today = dayKey(now, cfg.settings.timeZone);
  const yesterday = addDays(today, -1);
  const lastEnd = Math.max(0, ...rangesFor(cfg, yesterday).map((r) => r.end));
  return lastEnd > now ? yesterday : today;
};

/** A tiny per-key mutex: commands for one clinic-day run one at a time, in arrival order. */
const keyedMutex = () => {
  const tails = new Map<string, Promise<unknown>>();
  return <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const prev = tails.get(key) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => {});
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return run;
  };
};

export interface Actor {
  kind: 'patient' | 'desk' | 'doctor' | 'whatsapp' | 'system' | 'admin';
  userId?: string;
}

export interface Dispatched extends Result {
  clinicId: string;
  day: string;
}

/**
 * Runs the engine against the database.
 *  - one evening row per clinic and day, saved with `UPDATE … WHERE version = old`
 *  - before a command, patients it mentions are loaded from the database into state.patients
 *    (keyed by user id), so the engine always sees the current profile
 *  - after a command, the bookings and visits tables and learned visit lengths are projected
 *  - listeners hear about every saved change (Socket.IO) and every notice (WhatsApp / push)
 */
export const eveningService = (deps: {
  db: Db;
  now?: () => number;
  onChange?: (clinicId: string, day: string, state: ClinicState) => void;
  onNotices?: (clinic: ClinicRecord, day: string, notices: Notice[], state: ClinicState) => void;
  bookingDaysAhead: number;
}) => {
  const { db } = deps;
  const now = deps.now ?? Date.now;
  const lock = keyedMutex();
  const repos = makeRepos(db);

  const clinicOrThrow = async (r: Repos, clinicId: string) => {
    const c = await r.clinics.byId(clinicId);
    if (!c || !c.active) throw new EveningError('clinic_not_found', 404);
    return c;
  };

  /** Days a patient may book or act on: the current evening through N days ahead. */
  const checkDay = (cfg: ClinicRecord, day: string, mode: 'write' | 'read-past') => {
    if (!DAY_RE.test(day)) throw new EveningError('bad_day');
    const first = currentDay(cfg, now());
    if (day > addDays(first, deps.bookingDaysAhead)) throw new EveningError('day_out_of_range');
    if (day < first && mode === 'write') throw new EveningError('day_closed');
  };

  const salt = () => randomBytes(16).toString('base64url');

  /** Load an evening, creating it (empty) from the clinic's config when it doesn't exist yet. */
  const loadOrCreate = async (r: Repos, cfg: ClinicRecord, day: string, create: boolean) => {
    let row = await r.evenings.get(cfg.clinic.id, day);
    if (!row && create) {
      await r.evenings.insert(cfg.clinic.id, day, createEvening(cfg, day, salt()));
      row = await r.evenings.get(cfg.clinic.id, day);
    }
    if (!row) return row;
    // The clinic's and doctor's details follow the admin record, so an edit (or a location) shows tonight. Visit lengths
    // too: an evening made days ago by an early booking would otherwise start from (and save back) old ones.
    const { avgByReason, highByReason } = cfg.settings;
    return {
      ...row,
      state: {
        ...row.state, clinic: { ...row.state.clinic, ...cfg.clinic }, doctor: { ...row.state.doctor, ...cfg.doctor },
        settings: { ...row.state.settings, avgByReason, highByReason },
      },
    };
  };

  /**
   * The clinic's copy of a profile: medicine reminders stay with the patient, and of the home
   * vitals only the last three readings of each kind travel (enough for the doctor to see a trend).
   */
  const forClinic = (p: Profile): Profile => {
    const { reminders: _private, ...rest } = p;
    const vitals = p.vitals ?? [];
    const kinds = [...new Set(vitals.map((v) => v.kind))];
    return { ...rest, vitals: kinds.flatMap((k) => vitals.filter((v) => v.kind === k).slice(-3)) };
  };

  /** Put the database profiles of the patients a command mentions into the state. */
  const preloadPatients = async (r: Repos, state: ClinicState, cmd: Command, day: string) => {
    const put = async (userId: string) => {
      const loaded = await r.profiles.load(userId, 20);
      if (!loaded) return;
      const p = forClinic(loaded);
      if (state.doctor.deposit) p.misses = await r.bookings.misses(userId, state.clinic.id, day);
      // Drop stale copies of the same phone (e.g. an engine-made id from before they signed up).
      for (const [id, other] of Object.entries(state.patients)) if (id !== p.id && p.phone && other.phone === p.phone) delete state.patients[id];
      state.patients[p.id] = p;
    };
    if (cmd.type === 'book' && cmd.patientId && isUuid(cmd.patientId)) await put(cmd.patientId);
    const phone = 'phone' in cmd && typeof cmd.phone === 'string' ? normalizePhone(cmd.phone) : null;
    if (!phone) return;
    // Only accounts with a name: for a stranger the WhatsApp assistant must still ask who the
    // patient is. New people are turned into accounts after the command (adoptNewPatients).
    const user = await r.users.byPhone(phone);
    if (user?.name) await put(user.id);
  };

  /** Patients the engine just created (non-uuid ids) become user accounts, keyed by user id. */
  const adoptNewPatients = async (r: Repos, s: ClinicState) => {
    for (const p of Object.values(s.patients)) {
      if (isUuid(p.id)) continue;
      const phone = normalizePhone(p.phone);
      if (!phone) continue;
      const user = await r.users.upsertByPhone(phone, p.name);
      delete s.patients[p.id];
      s.patients[user.id] = { ...p, id: user.id, phone };
      for (const e of Object.values(s.entries)) if (e.patientId === p.id) e.patientId = user.id;
    }
  };

  const changedEntries = (before: ClinicState, after: ClinicState): Entry[] =>
    Object.values(after.entries).filter((e) => {
      const old = before.entries[e.id];
      return !old || old.status !== e.status || old.reason !== e.reason || old.name !== e.name || old.rangeId !== e.rangeId || old.patientId !== e.patientId || !!old.offer !== !!e.offer;
    });

  /** Log each visit that just finished, then plan from the clinic's real cases once there are enough of them. */
  const learnFromCases = async (r: Repos, clinicId: string, day: string, before: ClinicState, after: ClinicState) => {
    for (const e of Object.values(after.entries)) {
      const { called, finished } = e.times;
      if (e.status !== 'done' || before.entries[e.id]?.status === 'done' || !called || !finished) continue;
      await r.cases.record(clinicId, day, { ...e, times: { ...e.times, called, finished } });
      if (!after.settings.learnDurations) continue;
      const { n, median, p80 } = await r.cases.lengths(clinicId, e.reason);
      if (n < ENOUGH_CASES || !median || !p80) continue;
      const s = after.settings;
      after.settings = { ...s, avgByReason: { ...s.avgByReason, [e.reason]: median }, highByReason: { ...s.highByReason, [e.reason]: p80 } };
    }
  };

  const project = async (r: Repos, cfg: ClinicRecord, day: string, before: ClinicState, after: ClinicState) => {
    const changed = changedEntries(before, after);
    if (changed.length) await r.bookings.project(cfg.clinic.id, day, after, changed);
    for (const e of changed) {
      if (e.status !== 'done' || before.entries[e.id]?.status === 'done' || !isUuid(e.patientId)) continue;
      const { checkedIn, called, finished } = e.times;
      const duration = called && finished ? (finished - called) / MIN : undefined;
      await r.profiles.recordVisit({
        userId: e.patientId, clinicId: cfg.clinic.id, day, entryId: e.id,
        date: finished ? dayKey(finished, after.settings.timeZone) : day,
        doctor: after.doctor.name, forName: e.name, reason: e.reason, note: e.note || undefined,
        waitedMin: checkedIn && called ? Math.round((called - checkedIn) / MIN) : undefined,
        durationMin: duration !== undefined ? Math.max(1, Math.round(duration)) : undefined,
      });
    }
    // Learned visit lengths belong to the clinic, so tomorrow's evening starts from them.
    const { avgByReason, highByReason } = after.settings;
    if (JSON.stringify([before.settings.avgByReason, before.settings.highByReason]) !== JSON.stringify([avgByReason, highByReason])) {
      await r.clinics.update(cfg.clinic.id, { settings: { ...cfg.settings, avgByReason, highByReason } });
    }
  };

  const runOnce = async (clinicId: string, day: string, cmd: Command, actor: Actor) =>
    db.tx(async (q) => {
      const r = makeRepos(q);
      const cfg = await clinicOrThrow(r, clinicId);
      const row = await loadOrCreate(r, cfg, day, true);
      if (!row) throw new EveningError('evening_not_found', 404);
      const before = row.state;
      const working: ClinicState = { ...before, patients: { ...before.patients } };
      await preloadPatients(r, working, cmd, day);
      const result = apply(working, cmd, now());
      const lapsed = Object.values(before.entries).some((e) => e.offer && !result.state.entries[e.id]?.offer);
      const quietTick = cmd.type === 'tick' && result.notices.length === 0 && !lapsed;
      const changed = result.state !== working && !quietTick;
      if (changed) {
        await adoptNewPatients(r, result.state);
        await learnFromCases(r, clinicId, day, before, result.state);
        if (!(await r.evenings.save(clinicId, day, result.state, row.version))) throw new Conflict();
        await project(r, cfg, day, before, result.state);
      }
      if (cmd.type !== 'tick') {
        await r.logs.command({ clinicId, day, actor: actor.kind, userId: actor.userId, command: cmd, ok: result.ok, error: result.error });
      }
      return { cfg, result, changed };
    });

  return {
    currentDay,
    checkDay,

    /** Read an evening. Today and future days are created on first read; past days are not. */
    get: async (clinicId: string, day: string, opts: { allowPast?: boolean } = {}) => {
      const cfg = await clinicOrThrow(repos, clinicId);
      checkDay(cfg, day, opts.allowPast ? 'read-past' : 'write');
      const isPast = day < currentDay(cfg, now());
      // an evening that exists is read without waiting behind that clinic's commands; only creating one takes the lock
      const row = (await loadOrCreate(repos, cfg, day, false)) ?? (isPast ? undefined : await lock(`${clinicId}:${day}`, () => loadOrCreate(repos, cfg, day, true)));
      if (!row) throw new EveningError('evening_not_found', 404);
      return row.state;
    },

    /** Apply one command to one clinic-day, persist it, and tell listeners. */
    dispatch: async (clinicId: string, day: string, cmd: Command, actor: Actor): Promise<Dispatched> => {
      const out = await lock(`${clinicId}:${day}`, async () => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await runOnce(clinicId, day, cmd, actor);
          } catch (err) {
            // Another server saved this evening first: reload and run the command again.
            if (err instanceof Conflict && attempt < 3) continue;
            if (err instanceof Conflict) throw new EveningError('busy_try_again', 409);
            throw err;
          }
        }
      });
      if (out.changed) deps.onChange?.(clinicId, day, out.result.state);
      if (out.result.notices.length) deps.onNotices?.(out.cfg, day, out.result.notices, out.result.state);
      return { ...out.result, clinicId, day };
    },

    /**
     * Replace an evening wholesale (development reset). Goes through the same lock and a
     * version bump so open screens pick it up.
     */
    replace: async (clinicId: string, day: string, make: (cfg: ClinicRecord, old?: ClinicState) => ClinicState) => {
      const state = await lock(`${clinicId}:${day}`, async () => {
        const cfg = await clinicOrThrow(repos, clinicId);
        const old = (await repos.evenings.get(clinicId, day))?.state;
        const next = { ...make(cfg, old), version: (old?.version ?? 0) + 1 };
        await repos.bookings.clear(clinicId, day);
        await repos.evenings.overwrite(clinicId, day, next);
        return next;
      });
      deps.onChange?.(clinicId, day, state);
      return state;
    },

    /**
     * Account deletion: remove a person from every evening they appear in. Active bookings are
     * cancelled through the engine (so the desk and the line update), then personal details are
     * stripped from the stored state.
     */
    forgetPatient: async (userId: string, phone: string | null) => {
      const bookings = await repos.bookings.forUser(userId, '1970-01-01');
      const keys = new Map(bookings.map((b) => [`${b.clinicId}:${b.day}`, { clinicId: b.clinicId, day: b.day }]));
      // Today's evenings may hold WhatsApp conversations without a booking.
      for (const c of await repos.clinics.list()) {
        const day = currentDay(c, now());
        if (await repos.evenings.get(c.clinic.id, day)) keys.set(`${c.clinic.id}:${day}`, { clinicId: c.clinic.id, day });
      }
      for (const { clinicId, day } of keys.values()) {
        const row = await repos.evenings.get(clinicId, day);
        if (!row) continue;
        const cfg = await repos.clinics.byId(clinicId);
        const open = cfg && day >= currentDay(cfg, now());
        for (const e of Object.values(row.state.entries)) {
          if (open && e.patientId === userId && ['booked', 'coming', 'here_claimed', 'checked_in'].includes(e.status)) {
            await lock(`${clinicId}:${day}`, () => runOnce(clinicId, day, { type: 'cancel', entryId: e.id }, { kind: 'system' }));
          }
        }
        const state = await lock(`${clinicId}:${day}`, async () => {
          const cur = await repos.evenings.get(clinicId, day);
          if (!cur) return null;
          const s = structuredClone(cur.state);
          delete s.patients[userId];
          for (const e of Object.values(s.entries)) {
            if (e.patientId === userId || (phone && e.phone === phone)) Object.assign(e, { name: 'Deleted', phone: '', note: '', patientId: '' });
          }
          if (phone) {
            s.messages = s.messages.filter((m) => m.phone !== phone);
            delete s.convos[phone];
          }
          s.version += 1;
          if (!(await repos.evenings.save(clinicId, day, s, cur.version))) return null;
          return s;
        });
        if (state) deps.onChange?.(clinicId, day, state);
      }
    },
  };
};
export type EveningService = ReturnType<typeof eveningService>;
