import { createHash, randomBytes } from 'node:crypto';
import type { EveningFacts } from '@dorak/core';
import type {
  ClinicConfig, ClinicState, Entry, FamilyMember, MedReminder, Paper, Profile, Reason, Session, VisitRecord,
} from '@dorak/core';
import type { Db } from './client';
import type { Rulebook } from '../rulebook';

/**
 * Repositories: every SQL statement the API runs lives here, grouped by table.
 * `makeRepos(db)` works on the pool or on a transaction (`db.tx(q => makeRepos(q)…)`).
 * JSONB parameters are always passed through JSON.stringify (node-postgres would otherwise
 * turn JS arrays into Postgres arrays).
 */

const json = (v: unknown) => JSON.stringify(v ?? null);
const iso = (d: unknown): string => (d instanceof Date ? d.toISOString() : String(d));
const ms = (d: unknown): number => (d instanceof Date ? d.getTime() : new Date(String(d)).getTime());
const opt = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);

// ---------------------------------------------------------------- users

export interface User {
  id: string;
  phone: string | null;
  name: string;
  isAdmin: boolean;
  createdAt: string;
  deletedAt: string | null;
}
type UserRow = { id: string; phone: string | null; name: string; is_admin: boolean; created_at: Date; deleted_at: Date | null };
const toUser = (r: UserRow): User => ({
  id: r.id, phone: r.phone, name: r.name, isAdmin: r.is_admin, createdAt: iso(r.created_at), deletedAt: r.deleted_at ? iso(r.deleted_at) : null,
});
const USER_COLS = 'id, phone, name, is_admin, created_at, deleted_at';

const users = (db: Db) => ({
  byId: async (id: string) => {
    const r = await db.one<UserRow>(`SELECT ${USER_COLS} FROM users WHERE id = $1 AND deleted_at IS NULL`, [id]);
    return r && toUser(r);
  },
  byPhone: async (phone: string) => {
    const r = await db.one<UserRow>(`SELECT ${USER_COLS} FROM users WHERE phone = $1 AND deleted_at IS NULL`, [phone]);
    return r && toUser(r);
  },
  /** Find or create the account for a phone. A name only fills in a blank one. */
  upsertByPhone: async (phone: string, name = '') => {
    const r = await db.one<UserRow>(
      `INSERT INTO users (phone, name) VALUES ($1, $2)
       ON CONFLICT (phone) DO UPDATE SET name = CASE WHEN users.name = '' THEN EXCLUDED.name ELSE users.name END
       RETURNING ${USER_COLS}`,
      [phone, name.trim().slice(0, 80)],
    );
    return toUser(r!);
  },
  setName: (id: string, name: string) => db.query('UPDATE users SET name = $2 WHERE id = $1', [id, name.trim().slice(0, 80)]),
  setAdmin: (id: string, isAdmin: boolean) => db.query('UPDATE users SET is_admin = $2 WHERE id = $1', [id, isAdmin]),
  touchLogin: (id: string) => db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [id]),
  /**
   * Account deletion (both stores require it): remove personal data and free the phone number.
   * The row stays, anonymised, so logs and clinic records keep a valid reference.
   */
  scrub: async (id: string) => {
    await db.query('DELETE FROM patient_profiles WHERE user_id = $1', [id]);
    await db.query('DELETE FROM family_members WHERE user_id = $1', [id]);
    await db.query('DELETE FROM papers WHERE user_id = $1', [id]);
    await db.query('DELETE FROM visits WHERE user_id = $1', [id]);
    await db.query('DELETE FROM followups WHERE user_id = $1', [id]);
    await db.query('DELETE FROM push_tokens WHERE user_id = $1', [id]);
    await db.query('DELETE FROM medicines WHERE user_id = $1', [id]);
    await db.query('DELETE FROM assistant_reports WHERE user_id = $1', [id]);
    await db.query('DELETE FROM live_activity_tokens WHERE user_id = $1', [id]);
    await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [id]);
    await db.query('DELETE FROM staff WHERE user_id = $1', [id]);
    await db.query('DELETE FROM join_requests WHERE user_id = $1', [id]);
    await db.query('UPDATE bookings SET user_id = NULL, name = $2 WHERE user_id = $1', [id, 'Deleted']);
    await db.query(`UPDATE users SET phone = NULL, name = '', is_admin = false, deleted_at = now() WHERE id = $1`, [id]);
  },
});

// ---------------------------------------------------------------- profiles, family, papers, visits

type ProfileRow = {
  id: string; name: string; phone: string | null; birth_year: number | null; sex: 'female' | 'male' | null; blood_type: string | null;
  allergies: string[] | null; conditions: string[] | null; medications: string[] | null; emergency_contact: string | null;
  vitals: Profile['vitals'] | null; reminders: Profile['reminders'] | null;
};
type FamilyRow = { id: string; name: string; relation: string; birth_year: number | null; allergies: string[]; conditions: string[] };
type PaperRow = { id: string; kind: Paper['kind']; title: string; date: string; for_name: string; mime?: string | null };
type VisitRow = {
  id: string; date: string; doctor: string; for_name: string; reason: Reason; note: string | null; waited_min: number | null; duration_min: number | null;
};

const toFamily = (r: FamilyRow): FamilyMember => ({
  id: r.id, name: r.name, relation: r.relation, birthYear: opt(r.birth_year), allergies: r.allergies, conditions: r.conditions,
});
const toPaper = (r: PaperRow): Paper => ({
  id: r.id, kind: r.kind, title: r.title, date: r.date, forName: r.for_name,
  ...(r.mime ? { file: r.mime === 'application/pdf' ? 'pdf' as const : 'image' as const } : {}),
});
const toVisit = (r: VisitRow): VisitRecord => ({
  id: r.id, date: r.date, doctor: r.doctor, forName: r.for_name, reason: r.reason, note: opt(r.note),
  waitedMin: opt(r.waited_min), durationMin: opt(r.duration_min),
});

export type ProfilePatch = Partial<Pick<Profile,
  'name' | 'birthYear' | 'sex' | 'bloodType' | 'allergies' | 'conditions' | 'medications' | 'emergencyContact' | 'vitals'>>;

// ---------------------------------------------------------------- medicines and dose logs

interface MedRow {
  id: string; user_id: string; for_name: string | null; name: string; dose: string; form: string; times: string[]; active: boolean;
  vital: MedReminder['vital'] | null; by_name: string | null; by_clinic: string | null; from_day: string | null; until_day: string | null; sent_at: number | string | null;
}
const MED_COLS = ['id', 'user_id', 'for_name', 'name', 'dose', 'form', 'times', 'active', 'vital', 'by_name', 'by_clinic', 'from_day', 'until_day', 'sent_at'];
const medCols = (alias = '') => MED_COLS.map((c) => alias + c).join(', ');
/** Logs newer than this many days come back with each medicine (the week view and today's doses need 7). */
const LOG_DAYS = 14;

const toMeds = async (db: Db, rows: MedRow[]): Promise<MedReminder[]> => {
  if (!rows.length) return [];
  const logs = await db.query<{ medicine_id: string; slot: string; status: 'taken' | 'skipped' }>(
    `SELECT medicine_id, slot, status FROM dose_logs WHERE medicine_id = ANY($1) AND at > now() - interval '${LOG_DAYS} days' ORDER BY slot`,
    [rows.map((r) => r.id)],
  );
  return rows.map((r) => {
    const mine = logs.filter((l) => l.medicine_id === r.id);
    return {
      id: r.id, name: r.name, dose: r.dose, form: r.form, times: r.times, active: r.active,
      taken: mine.filter((l) => l.status === 'taken').map((l) => l.slot),
      skipped: mine.filter((l) => l.status === 'skipped').map((l) => l.slot),
      ...(r.for_name ? { forName: r.for_name } : {}),
      ...(r.vital ? { vital: r.vital } : {}),
      ...(r.by_name ? { by: r.by_name } : {}),
      ...(r.by_clinic ? { byClinic: r.by_clinic } : {}),
      ...(r.from_day ? { from: r.from_day } : {}),
      ...(r.until_day ? { until: r.until_day } : {}),
      ...(r.sent_at !== null ? { sentAt: Number(r.sent_at) } : {}),
    };
  });
};

export type NewMedicine = Pick<MedReminder, 'name' | 'dose' | 'times'> & Partial<Pick<MedReminder, 'forName' | 'form' | 'vital' | 'active' | 'by' | 'byClinic' | 'from' | 'until' | 'sentAt'>>;

const medicines = (db: Db) => ({
  list: async (userId: string) =>
    toMeds(db, await db.query<MedRow>(`SELECT ${medCols()} FROM medicines WHERE user_id = $1 ORDER BY created_at`, [userId])),
  create: async (userId: string, m: NewMedicine) => {
    const id = `md${randomBytes(8).toString('hex')}`;
    await db.query(
      `INSERT INTO medicines (${medCols()})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [id, userId, m.forName ?? null, m.name, m.dose, m.form ?? 'tablet', json(m.times), m.active ?? true, m.vital ?? null,
        m.by ?? null, m.byClinic ?? null, m.from ?? null, m.until ?? null, m.sentAt ?? null],
    );
    return id;
  },
  /** The patient's own edit. A doctor's home-plan item keeps its plan fields; only its times and on/off change. */
  update: async (userId: string, id: string, p: Partial<Pick<MedReminder, 'name' | 'dose' | 'form' | 'times' | 'forName' | 'active'>>) => {
    const row = await db.one<MedRow>(`SELECT ${medCols()} FROM medicines WHERE id = $1 AND user_id = $2`, [id, userId]);
    if (!row) return false;
    const plan = !!row.by_clinic;
    const cols: [string, unknown][] = [];
    if (p.times) cols.push(['times', json(p.times)]);
    if (p.active !== undefined) cols.push(['active', p.active]);
    if (!plan) {
      if (p.name !== undefined) cols.push(['name', p.name]);
      if (p.dose !== undefined) cols.push(['dose', p.dose]);
      if (p.form !== undefined) cols.push(['form', p.form]);
      if ('forName' in p) cols.push(['for_name', p.forName ?? null]);
    }
    if (cols.length) {
      const set = cols.map(([c], i) => `${c} = $${i + 3}`).join(', ');
      await db.query(`UPDATE medicines SET ${set}, updated_at = now() WHERE id = $1 AND user_id = $2`, [id, userId, ...cols.map(([, v]) => v)]);
    }
    return true;
  },
  remove: async (userId: string, id: string) =>
    (await db.query<{ id: string }>('DELETE FROM medicines WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId])).length > 0,
  /** Mark one dose taken or skipped (null undoes it). Only the owner's medicines. */
  log: async (userId: string, id: string, slot: string, status: 'taken' | 'skipped' | null) => {
    const own = await db.one<{ id: string }>('SELECT id FROM medicines WHERE id = $1 AND user_id = $2', [id, userId]);
    if (!own) return false;
    if (status === null) await db.query('DELETE FROM dose_logs WHERE medicine_id = $1 AND slot = $2', [id, slot]);
    else await db.query(
      `INSERT INTO dose_logs (medicine_id, slot, status) VALUES ($1, $2, $3)
       ON CONFLICT (medicine_id, slot) DO UPDATE SET status = EXCLUDED.status, at = now()`, [id, slot, status]);
    return true;
  },
  /** Patients with at least one home-plan item from this clinic, with that clinic's items. */
  fromClinic: async (clinicId: string) => {
    const rows = await db.query<MedRow & { patient_name: string; vitals: Profile['vitals'] | null }>(
      `SELECT ${medCols('m.')}, u.name AS patient_name, p.vitals
       FROM medicines m JOIN users u ON u.id = m.user_id LEFT JOIN patient_profiles p ON p.user_id = m.user_id
       WHERE m.by_clinic = $1 AND u.deleted_at IS NULL ORDER BY m.created_at LIMIT 500`, [clinicId]);
    const meds = await toMeds(db, rows);
    const byUser = new Map<string, { id: string; name: string; vitals: Profile['vitals'] | null; reminders: MedReminder[] }>();
    rows.forEach((r, n) => {
      const u = byUser.get(r.user_id) ?? { id: r.user_id, name: r.patient_name, vitals: r.vitals, reminders: [] };
      u.reminders.push(meds[n]!);
      byUser.set(r.user_id, u);
    });
    return [...byUser.values()];
  },
  /** Active medicines of everyone with a phone number, for dose alerts. */
  forAlerts: async () => {
    const rows = await db.query<MedRow & { phone: string; patient_name: string }>(
      `SELECT ${medCols('m.')}, u.phone, u.name AS patient_name
       FROM medicines m JOIN users u ON u.id = m.user_id WHERE m.active AND u.deleted_at IS NULL AND u.phone IS NOT NULL`);
    const meds = await toMeds(db, rows);
    return rows.map((r, n) => ({ userId: r.user_id, phone: r.phone, name: r.patient_name, med: meds[n]! }));
  },
  /** Claim the alert for one dose; false when it was already sent, so it never goes twice. */
  claimAlert: async (id: string, slot: string, channel: string) =>
    (await db.query<{ slot: string }>(
      'INSERT INTO dose_alerts (medicine_id, slot, channel) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING slot', [id, slot, channel])).length > 0,
});

const profiles = (db: Db) => ({
  /** The whole profile in the engine's shape (id = user id). */
  load: async (userId: string, visitLimit = 50): Promise<Profile | undefined> => {
    const r = await db.one<ProfileRow>(
      `SELECT u.id, u.name, u.phone, p.birth_year, p.sex, p.blood_type, p.allergies, p.conditions, p.medications, p.emergency_contact, p.vitals, p.reminders
       FROM users u LEFT JOIN patient_profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [userId],
    );
    if (!r) return undefined;
    const [family, papers, visits, reminders] = await Promise.all([
      db.query<FamilyRow>('SELECT id, name, relation, birth_year, allergies, conditions FROM family_members WHERE user_id = $1 ORDER BY created_at', [userId]),
      db.query<PaperRow>(
        `SELECT p.id, p.kind, p.title, p.date, p.for_name, f.mime FROM papers p LEFT JOIN paper_files f ON f.paper_id = p.id
         WHERE p.user_id = $1 ORDER BY p.date DESC, p.created_at DESC`,
        [userId],
      ),
      db.query<VisitRow>(
        'SELECT id, date, doctor, for_name, reason, note, waited_min, duration_min FROM visits WHERE user_id = $1 ORDER BY date DESC, created_at DESC LIMIT $2',
        [userId, visitLimit],
      ),
      medicines(db).list(userId),
    ]);
    return {
      id: r.id,
      name: r.name,
      phone: r.phone ?? '',
      birthYear: opt(r.birth_year),
      sex: opt(r.sex),
      bloodType: opt(r.blood_type),
      allergies: r.allergies ?? [],
      conditions: r.conditions ?? [],
      medications: r.medications ?? [],
      emergencyContact: opt(r.emergency_contact),
      vitals: r.vitals ?? [],
      reminders,
      family: family.map(toFamily),
      papers: papers.map(toPaper),
      visits: visits.map(toVisit),
    };
  },
  /** Patients with at least one home-plan item from this clinic (for the doctor's follow-up list). */
  withPlansFrom: (clinicId: string) => medicines(db).fromClinic(clinicId),
  /** Update only the fields present in the patch; `null`-ish clears optional ones. */
  patch: async (userId: string, p: ProfilePatch) => {
    if (p.name !== undefined) await db.query('UPDATE users SET name = $2 WHERE id = $1', [userId, p.name.trim().slice(0, 80)]);
    await db.query('INSERT INTO patient_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
    const cols: [string, unknown][] = [];
    if ('birthYear' in p) cols.push(['birth_year', p.birthYear ?? null]);
    if ('sex' in p) cols.push(['sex', p.sex ?? null]);
    if ('bloodType' in p) cols.push(['blood_type', p.bloodType ?? null]);
    if ('allergies' in p) cols.push(['allergies', json(p.allergies ?? [])]);
    if ('conditions' in p) cols.push(['conditions', json(p.conditions ?? [])]);
    if ('medications' in p) cols.push(['medications', json(p.medications ?? [])]);
    if ('emergencyContact' in p) cols.push(['emergency_contact', p.emergencyContact ?? null]);
    if ('vitals' in p) cols.push(['vitals', json(p.vitals ?? [])]);
    if (!cols.length) return;
    const set = cols.map(([c], i) => `${c} = $${i + 2}`).join(', ');
    await db.query(`UPDATE patient_profiles SET ${set}, updated_at = now() WHERE user_id = $1`, [userId, ...cols.map(([, v]) => v)]);
  },

  addFamily: async (userId: string, m: Omit<FamilyMember, 'id'>) => {
    const r = await db.one<FamilyRow>(
      `INSERT INTO family_members (user_id, name, relation, birth_year, allergies, conditions) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, relation, birth_year, allergies, conditions`,
      [userId, m.name, m.relation, m.birthYear ?? null, json(m.allergies ?? []), json(m.conditions ?? [])],
    );
    return toFamily(r!);
  },
  updateFamily: async (userId: string, id: string, m: Omit<FamilyMember, 'id'>) => {
    const r = await db.one<FamilyRow>(
      `UPDATE family_members SET name = $3, relation = $4, birth_year = $5, allergies = $6, conditions = $7
       WHERE user_id = $1 AND id = $2 RETURNING id, name, relation, birth_year, allergies, conditions`,
      [userId, id, m.name, m.relation, m.birthYear ?? null, json(m.allergies ?? []), json(m.conditions ?? [])],
    );
    return r && toFamily(r);
  },
  removeFamily: async (userId: string, id: string) =>
    (await db.query('DELETE FROM family_members WHERE user_id = $1 AND id = $2 RETURNING id', [userId, id])).length > 0,

  addPaper: async (userId: string, p: Omit<Paper, 'id'>) => {
    const r = await db.one<PaperRow>(
      'INSERT INTO papers (user_id, kind, title, date, for_name) VALUES ($1, $2, $3, $4, $5) RETURNING id, kind, title, date, for_name',
      [userId, p.kind, p.title, p.date, p.forName],
    );
    return toPaper(r!);
  },
  removePaper: async (userId: string, id: string) =>
    (await db.query('DELETE FROM papers WHERE user_id = $1 AND id = $2 RETURNING id', [userId, id])).length > 0,
  /** Attach (or replace) a paper's file; false when the paper isn't this user's. */
  setPaperFile: async (userId: string, id: string, mime: string, data: Buffer) =>
    (await db.query(
      `INSERT INTO paper_files (paper_id, mime, size, data) SELECT id, $3, $4, $5 FROM papers WHERE user_id = $1 AND id = $2
       ON CONFLICT (paper_id) DO UPDATE SET mime = EXCLUDED.mime, size = EXCLUDED.size, data = EXCLUDED.data, created_at = now()
       RETURNING paper_id`,
      [userId, id, mime, data.length, data],
    )).length > 0,
  /** Bytes of all of a user's files, for the storage cap. */
  fileBytes: async (userId: string) =>
    Number((await db.one<{ n: string | number }>(
      'SELECT coalesce(sum(f.size), 0) AS n FROM paper_files f JOIN papers p ON p.id = f.paper_id WHERE p.user_id = $1', [userId],
    ))?.n ?? 0),
  paperFile: async (id: string) => {
    const r = await db.one<{ mime: string; data: Uint8Array }>('SELECT mime, data FROM paper_files WHERE paper_id = $1', [id]);
    return r && { mime: r.mime, data: Buffer.from(r.data) };
  },

  rateVisit: async (userId: string, clinicId: string, day: string, entryId: string, stars: number) =>
    (await db.query<{ id: string }>(
      'UPDATE visits SET rating = $5 WHERE user_id = $1 AND clinic_id = $2 AND day = $3 AND entry_id = $4 RETURNING id',
      [userId, clinicId, day, entryId, stars],
    )).length > 0,
  /** Stars given on WhatsApp name no visit: they are for this phone's latest one at the clinic. */
  rateLatestVisit: (phone: string, clinicId: string, stars: number) =>
    db.query(
      `UPDATE visits SET rating = $3 WHERE id = (
         SELECT v.id FROM visits v JOIN users u ON u.id = v.user_id
         WHERE u.phone = $1 AND v.clinic_id = $2 AND v.created_at > now() - interval '3 days' ORDER BY v.created_at DESC LIMIT 1)`,
      [phone, clinicId, stars],
    ),
  visits: async (userId: string, limit = 100) =>
    (await db.query<VisitRow>(
      'SELECT id, date, doctor, for_name, reason, note, waited_min, duration_min FROM visits WHERE user_id = $1 ORDER BY date DESC, created_at DESC LIMIT $2',
      [userId, limit],
    )).map(toVisit),
  /** One visit per finished entry; re-projecting the same entry is a no-op. */
  recordVisit: (v: { userId: string; clinicId: string; day: string; entryId: string } & Omit<VisitRecord, 'id'>) =>
    db.query(
      `INSERT INTO visits (user_id, clinic_id, day, entry_id, date, doctor, for_name, reason, note, waited_min, duration_min)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (clinic_id, day, entry_id) DO NOTHING`,
      [v.userId, v.clinicId, v.day, v.entryId, v.date, v.doctor, v.forName, v.reason, v.note ?? null, v.waitedMin ?? null, v.durationMin ?? null],
    ),
});

// ---------------------------------------------------------------- clinics, doctors, staff

export type StaffRole = 'owner' | 'secretary' | 'doctor';
export interface ClinicRecord extends ClinicConfig {
  waPhoneNumberId: string | null;
  active: boolean;
}
type ClinicRow = {
  id: string; name: string; area: string; address: string; desk_phone: string; lat: number | null; lng: number | null; settings: ClinicConfig['settings']; sessions: Session[];
  range_minutes: number; wa_phone_number_id: string | null; active: boolean;
  d_id: string | null; d_name: string | null; specialty: string | null; fee: number | null; d_phone: string | null; rating: number | null;
  reviews: number | null; years: number | null; credentials: string | null; photo_url: string | null; review_url: string | null; deposit: ClinicConfig['doctor']['deposit'] | null;
};
const CLINIC_SELECT = `
  SELECT c.id, c.name, c.area, c.address, c.desk_phone, c.lat, c.lng, c.settings, c.sessions, c.range_minutes, c.wa_phone_number_id, c.active,
         d.id AS d_id, d.name AS d_name, d.specialty, d.fee, d.phone AS d_phone, d.rating, d.reviews, d.years, d.credentials, d.photo_url, d.review_url, d.deposit
  FROM clinics c LEFT JOIN doctors d ON d.clinic_id = c.id`;
const toClinic = (r: ClinicRow): ClinicRecord => ({
  clinic: {
    id: r.id, name: r.name, area: r.area, address: r.address, deskPhone: r.desk_phone,
    ...(r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : {}),
  },
  doctor: {
    id: r.d_id ?? '', name: r.d_name ?? '', specialty: r.specialty ?? '', fee: r.fee ?? 0, phone: r.d_phone ?? '',
    rating: r.rating ?? 0, reviews: r.reviews ?? 0, years: r.years ?? 0, credentials: r.credentials ?? '',
    ...(r.photo_url ? { photo: r.photo_url } : {}),
    // always present, so one that was removed also leaves evenings already saved
    reviewUrl: r.review_url ?? undefined,
    deposit: r.deposit ?? undefined,
  },
  settings: r.settings,
  sessions: r.sessions,
  rangeMinutes: r.range_minutes,
  waPhoneNumberId: r.wa_phone_number_id,
  active: r.active,
});

export interface NewClinic {
  id?: string;
  clinic: Omit<ClinicConfig['clinic'], 'id'>;
  doctor: Omit<ClinicConfig['doctor'], 'id'>;
  settings: ClinicConfig['settings'];
  sessions: Session[];
  rangeMinutes: number;
  waPhoneNumberId?: string | null;
}

const clinics = (db: Db) => ({
  list: async (opts: { includeInactive?: boolean } = {}) =>
    (await db.query<ClinicRow>(`${CLINIC_SELECT} ${opts.includeInactive ? '' : 'WHERE c.active'} ORDER BY c.name`)).map(toClinic),
  byId: async (id: string) => {
    const r = await db.one<ClinicRow>(`${CLINIC_SELECT} WHERE c.id = $1`, [id]);
    return r && toClinic(r);
  },
  byWaPhoneNumberId: async (phoneNumberId: string) => {
    const r = await db.one<ClinicRow>(`${CLINIC_SELECT} WHERE c.wa_phone_number_id = $1 AND c.active`, [phoneNumberId]);
    return r && toClinic(r);
  },
  create: async (n: NewClinic) => {
    const c = await db.one<{ id: string }>(
      `INSERT INTO clinics (id, name, area, address, desk_phone, settings, sessions, range_minutes, wa_phone_number_id, lat, lng)
       VALUES (COALESCE($1, gen_random_uuid()::text), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [n.id ?? null, n.clinic.name, n.clinic.area, n.clinic.address, n.clinic.deskPhone, json(n.settings), json(n.sessions), n.rangeMinutes, n.waPhoneNumberId ?? null,
        n.clinic.lat ?? null, n.clinic.lng ?? null],
    );
    const d = n.doctor;
    await db.query(
      `INSERT INTO doctors (clinic_id, name, specialty, fee, phone, rating, reviews, years, credentials, photo_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [c!.id, d.name, d.specialty, d.fee, d.phone, d.rating, d.reviews, d.years, d.credentials, d.photo || null],
    );
    return c!.id;
  },
  /** Remove a clinic with its doctor, staff, evenings and bookings (patients' own visit history is kept). */
  remove: async (id: string) => (await db.query('DELETE FROM clinics WHERE id = $1 RETURNING id', [id])).length > 0,
  update: async (id: string, p: Partial<Omit<NewClinic, 'id' | 'doctor'>> & { active?: boolean }) => {
    const cols: [string, unknown][] = [];
    if (p.clinic) {
      cols.push(['name', p.clinic.name], ['area', p.clinic.area], ['address', p.clinic.address], ['desk_phone', p.clinic.deskPhone],
        ['lat', p.clinic.lat ?? null], ['lng', p.clinic.lng ?? null]);
    }
    if (p.settings) cols.push(['settings', json(p.settings)]);
    if (p.sessions) cols.push(['sessions', json(p.sessions)]);
    if (p.rangeMinutes !== undefined) cols.push(['range_minutes', p.rangeMinutes]);
    if (p.waPhoneNumberId !== undefined) cols.push(['wa_phone_number_id', p.waPhoneNumberId]);
    if (p.active !== undefined) cols.push(['active', p.active]);
    if (!cols.length) return;
    const set = cols.map(([c], i) => `${c} = $${i + 2}`).join(', ');
    await db.query(`UPDATE clinics SET ${set}, updated_at = now() WHERE id = $1`, [id, ...cols.map(([, v]) => v)]);
  },
  updateDoctor: (clinicId: string, d: Omit<ClinicConfig['doctor'], 'id'>, userId?: string | null) =>
    db.query(
      `UPDATE doctors SET name = $2, specialty = $3, fee = $4, phone = $5, rating = $6, reviews = $7, years = $8, credentials = $9,
         user_id = COALESCE($10, user_id), photo_url = $11 WHERE clinic_id = $1`,
      [clinicId, d.name, d.specialty, d.fee, d.phone, d.rating, d.reviews, d.years, d.credentials, userId ?? null, d.photo || null],
    ),

  setReviewUrl: (clinicId: string, url: string | null) => db.query('UPDATE doctors SET review_url = $2 WHERE clinic_id = $1', [clinicId, url]),

  setDeposit: (clinicId: string, d: ClinicConfig['doctor']['deposit'] | null) => db.query('UPDATE doctors SET deposit = $2 WHERE clinic_id = $1', [clinicId, d ? json(d) : null]),

  addStaff: (clinicId: string, userId: string, role: StaffRole) =>
    db.query('INSERT INTO staff (clinic_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [clinicId, userId, role]),
  removeStaff: async (clinicId: string, userId: string, role: StaffRole) =>
    (await db.query('DELETE FROM staff WHERE clinic_id = $1 AND user_id = $2 AND role = $3 RETURNING user_id', [clinicId, userId, role])).length > 0,
  staff: (clinicId: string) =>
    db.query<{ user_id: string; role: StaffRole; name: string; phone: string | null }>(
      `SELECT s.user_id, s.role, u.name, u.phone FROM staff s JOIN users u ON u.id = s.user_id
       WHERE s.clinic_id = $1 AND u.deleted_at IS NULL ORDER BY s.role, u.name`,
      [clinicId],
    ),
  rolesOf: (userId: string) =>
    db.query<{ clinic_id: string; role: StaffRole }>('SELECT clinic_id, role FROM staff WHERE user_id = $1', [userId]),
});

// ---------------------------------------------------------------- evenings and the bookings projection

export interface EveningRow {
  clinicId: string;
  day: string;
  state: ClinicState;
  version: number;
}

const evenings = (db: Db) => ({
  get: async (clinicId: string, day: string): Promise<EveningRow | undefined> => {
    const r = await db.one<{ state: ClinicState; version: number }>('SELECT state, version FROM evenings WHERE clinic_id = $1 AND day = $2', [clinicId, day]);
    return r && { clinicId, day, state: r.state, version: r.version };
  },
  /** Insert a fresh evening unless one already exists (two servers may race to create it). */
  insert: (clinicId: string, day: string, state: ClinicState) =>
    db.query('INSERT INTO evenings (clinic_id, day, state, version) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [clinicId, day, json(state), state.version]),
  /** Optimistic save: only succeeds if nobody else saved since `oldVersion` was loaded. */
  save: async (clinicId: string, day: string, state: ClinicState, oldVersion: number) =>
    (await db.query(
      'UPDATE evenings SET state = $3, version = $4, updated_at = now() WHERE clinic_id = $1 AND day = $2 AND version = $5 RETURNING version',
      [clinicId, day, json(state), state.version, oldVersion],
    )).length === 1,
  /** Replace an evening outright (dev reset only). */
  overwrite: (clinicId: string, day: string, state: ClinicState) =>
    db.query(
      `INSERT INTO evenings (clinic_id, day, state, version) VALUES ($1, $2, $3, $4)
       ON CONFLICT (clinic_id, day) DO UPDATE SET state = EXCLUDED.state, version = EXCLUDED.version, updated_at = now()`,
      [clinicId, day, json(state), state.version],
    ),
  /** After a schedule change: forget future evenings nobody has booked, so they are rebuilt. */
  dropEmptyAfter: (clinicId: string, day: string) =>
    db.query(`DELETE FROM evenings WHERE clinic_id = $1 AND day > $2 AND state->'entries' = '{}'::jsonb`, [clinicId, day]),
  /** What the doctor's numbers need from each evening, without its messages and profiles. */
  facts: async (clinicId: string, from: string, to: string): Promise<EveningFacts[]> =>
    (await db.query<{ day: string; entries: ClinicState['entries']; ranges: ClinicState['ranges']; doctor: ClinicState['doctorStatus'] }>(
      `SELECT day, state->'entries' AS entries, state->'ranges' AS ranges, state->'doctorStatus' AS doctor
       FROM evenings WHERE clinic_id = $1 AND day BETWEEN $2 AND $3 ORDER BY day`,
      [clinicId, from, to],
    )).map((r) => ({ day: r.day, entries: Object.values(r.entries), ranges: r.ranges, arrivedAt: r.doctor.arrivedAt })),
  /** True for the one caller that gets to tell the doctor about this evening. */
  claimReport: async (clinicId: string, day: string) =>
    (await db.query('UPDATE evenings SET reported_at = now() WHERE clinic_id = $1 AND day = $2 AND reported_at IS NULL RETURNING day', [clinicId, day])).length === 1,
  /** Patients' stars at a clinic: how many gave each. */
  stars: async (clinicId: string, from: string, to: string) =>
    (await db.query<{ rating: number; n: number }>(
      'SELECT rating, count(*)::int AS n FROM visits WHERE clinic_id = $1 AND day BETWEEN $2 AND $3 AND rating IS NOT NULL GROUP BY rating',
      [clinicId, from, to],
    )),
  /** Waiting and no-shows per clinic, for comparing similar ones. */
  compare: (clinicIds: string[], from: string, to: string) =>
    db.query<{ clinic_id: string; seen: number; missed: number; wait: number | null }>(
      `SELECT b.clinic_id, (count(*) FILTER (WHERE b.status = 'done'))::int AS seen, (count(*) FILTER (WHERE b.status = 'no_show'))::int AS missed,
         avg(v.waited_min)::float8 AS wait
       FROM bookings b LEFT JOIN visits v ON v.clinic_id = b.clinic_id AND v.day = b.day AND v.entry_id = b.entry_id
       WHERE b.clinic_id = ANY($1) AND b.day BETWEEN $2 AND $3 GROUP BY b.clinic_id`,
      [clinicIds, from, to],
    ),
  /** Later days with an offer or a deposit still waiting for an answer: their evenings tick too, so it lapses. */
  daysWaiting: async (clinicId: string, after: string) =>
    (await db.query<{ day: string }>(
      `SELECT to_char(day, 'YYYY-MM-DD') AS day FROM evenings WHERE clinic_id = $1 AND day > $2 AND (jsonb_path_exists(state, '$.entries.*.offer') OR jsonb_path_exists(state, '$.entries.*.deposit.until')) ORDER BY day DESC`,
      [clinicId, after],
    )).map((r) => r.day),
  daysWithEvenings: (day: string) =>
    db.query<{ clinic_id: string; day: string }>('SELECT clinic_id, day FROM evenings WHERE day = $1', [day]),
});

export interface BookingRow {
  clinicId: string;
  day: string;
  entryId: string;
  userId: string | null;
  liveCode: string;
  token: number;
  name: string;
  status: Entry['status'];
  reason: Reason;
  source: Entry['source'];
  rangeStart: number | null;
}
type BookingDbRow = {
  clinic_id: string; day: string; entry_id: string; user_id: string | null; live_code: string; token: number; name: string;
  status: Entry['status']; reason: Reason; source: Entry['source']; range_start: Date | null;
};
const toBooking = (r: BookingDbRow): BookingRow => ({
  clinicId: r.clinic_id, day: r.day, entryId: r.entry_id, userId: r.user_id, liveCode: r.live_code, token: r.token, name: r.name,
  status: r.status, reason: r.reason, source: r.source, rangeStart: r.range_start ? ms(r.range_start) : null,
});
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID_RE.test(s);

const bookings = (db: Db) => ({
  /** Mirror these entries of an evening into the bookings table (for "my bookings" and live links). */
  project: async (clinicId: string, day: string, state: ClinicState, entries: Entry[]) => {
    for (const e of entries) {
      const range = state.ranges.find((r) => r.id === e.rangeId);
      await db.query(
        `INSERT INTO bookings (clinic_id, day, entry_id, user_id, live_code, token, name, status, reason, source, range_start)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (clinic_id, day, entry_id) DO UPDATE SET
           status = EXCLUDED.status, reason = EXCLUDED.reason, name = EXCLUDED.name, range_start = EXCLUDED.range_start, updated_at = now()`,
        [
          clinicId, day, e.id, isUuid(e.patientId) ? e.patientId : null, e.liveCode, e.token, e.name, e.status, e.reason, e.source,
          range ? new Date(range.start).toISOString() : null,
        ],
      );
    }
  },
  /** Forget the projection of one evening (dev reset only). */
  clear: (clinicId: string, day: string) => db.query('DELETE FROM bookings WHERE clinic_id = $1 AND day = $2', [clinicId, day]),
  byLiveCode: async (code: string) => {
    const r = await db.one<BookingDbRow>('SELECT * FROM bookings WHERE live_code = $1', [code]);
    return r && toBooking(r);
  },
  forUser: async (userId: string, fromDay: string) =>
    (await db.query<BookingDbRow>('SELECT * FROM bookings WHERE user_id = $1 AND day >= $2 ORDER BY day, range_start', [userId, fromDay])).map(toBooking),
  /** Visits this account missed at the clinic in the past year. An evening where nobody was seen says nothing about the patient. */
  misses: async (userId: string, clinicId: string, day: string) =>
    (await db.one<{ n: number }>(
      `SELECT count(*)::int AS n FROM bookings b WHERE user_id = $1 AND clinic_id = $2 AND status = 'no_show' AND day BETWEEN $3::date - 365 AND $3::date
         AND EXISTS (SELECT 1 FROM bookings d WHERE d.clinic_id = b.clinic_id AND d.day = b.day AND d.status = 'done')`,
      [userId, clinicId, day],
    ))?.n ?? 0,
  /** Open visits at this clinic on `day` or later. */
  upcomingAt: async (clinicId: string, day: string) =>
    Number((await db.one<{ n: string | number }>(
      `SELECT count(*) AS n FROM bookings WHERE clinic_id = $1 AND day >= $2 AND status IN ('booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor')`,
      [clinicId, day],
    ))?.n ?? 0),
  /** Days before `day` that still have open visits at this clinic. */
  openBefore: async (clinicId: string, day: string) =>
    (await db.query<{ day: string }>(
      `SELECT DISTINCT to_char(day, 'YYYY-MM-DD') AS day FROM bookings
       WHERE clinic_id = $1 AND day < $2 AND status IN ('booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor') ORDER BY day`,
      [clinicId, day],
    )).map((r) => r.day),
});

// ---------------------------------------------------------------- auth: OTP codes and refresh tokens

const auth = (db: Db) => ({
  createOtp: (o: { phone: string; codeHash: string; expiresAt: Date; channel: string; ip?: string }) =>
    db.query('INSERT INTO otp_codes (phone, code_hash, expires_at, channel, ip) VALUES ($1, $2, $3, $4, $5)', [
      o.phone, o.codeHash, o.expiresAt.toISOString(), o.channel, o.ip ?? null,
    ]),
  /** How many codes were sent to a phone (or from an IP) since a moment. */
  countOtpSince: async (by: { phone?: string; ip?: string }, since: Date) => {
    const col = by.phone ? 'phone' : 'ip';
    const r = await db.one<{ n: number }>(`SELECT count(*)::int AS n FROM otp_codes WHERE ${col} = $1 AND created_at > $2`, [
      by.phone ?? by.ip, since.toISOString(),
    ]);
    return r?.n ?? 0;
  },
  /** The newest live code for a phone, locked so concurrent attempts are counted correctly. */
  latestOtp: async (phone: string) => {
    const r = await db.one<{ id: string; code_hash: string; expires_at: Date; attempts: number; consumed_at: Date | null }>(
      'SELECT id, code_hash, expires_at, attempts, consumed_at FROM otp_codes WHERE phone = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
      [phone],
    );
    return r && { id: r.id, codeHash: r.code_hash, expiresAt: ms(r.expires_at), attempts: r.attempts, consumed: r.consumed_at !== null };
  },
  bumpOtpAttempts: (id: string) => db.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [id]),
  consumeOtp: (id: string) => db.query('UPDATE otp_codes SET consumed_at = now() WHERE id = $1', [id]),
  purgeOtps: (before: Date) => db.query('DELETE FROM otp_codes WHERE created_at < $1', [before.toISOString()]),

  createRefresh: (r: { userId: string; familyId: string; tokenHash: string; expiresAt: Date; userAgent?: string }) =>
    db.query('INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, user_agent) VALUES ($1, $2, $3, $4, $5)', [
      r.userId, r.familyId, r.tokenHash, r.expiresAt.toISOString(), r.userAgent?.slice(0, 200) ?? null,
    ]),
  refreshByHash: async (tokenHash: string) => {
    const r = await db.one<{ id: string; user_id: string; family_id: string; expires_at: Date; used_at: Date | null; revoked_at: Date | null }>(
      'SELECT id, user_id, family_id, expires_at, used_at, revoked_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
      [tokenHash],
    );
    return r && { id: r.id, userId: r.user_id, familyId: r.family_id, expiresAt: ms(r.expires_at), used: r.used_at !== null, revoked: r.revoked_at !== null };
  },
  markRefreshUsed: (id: string) => db.query('UPDATE refresh_tokens SET used_at = now() WHERE id = $1', [id]),
  revokeFamily: (familyId: string) => db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [familyId]),
  revokeUser: (userId: string) => db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]),
});

// ---------------------------------------------------------------- push tokens, consents, logs, webhook dedupe

const push = (db: Db) => ({
  register: (userId: string, token: string, platform: 'android' | 'ios' | 'web') =>
    db.query(
      `INSERT INTO push_tokens (token, user_id, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()`,
      [token, userId, platform],
    ),
  remove: (userId: string, token: string) => db.query('DELETE FROM push_tokens WHERE user_id = $1 AND token = $2', [userId, token]),
  drop: (token: string) => db.query('DELETE FROM push_tokens WHERE token = $1', [token]),
  forPhone: (phone: string) =>
    db.query<{ token: string; platform: 'android' | 'ios' | 'web' }>(
      'SELECT t.token, t.platform FROM push_tokens t JOIN users u ON u.id = t.user_id WHERE u.phone = $1 AND u.deleted_at IS NULL',
      [phone],
    ),
});

export interface Consent {
  kind: string;
  version: string;
  granted: boolean;
  at: string;
}
const consents = (db: Db) => ({
  record: (userId: string, c: Omit<Consent, 'at'>) =>
    db.query('INSERT INTO consents (user_id, kind, version, granted) VALUES ($1, $2, $3, $4)', [userId, c.kind, c.version, c.granted]),
  /** The latest answer per consent kind. */
  current: async (userId: string): Promise<Consent[]> =>
    (await db.query<{ kind: string; version: string; granted: boolean; at: Date }>(
      'SELECT DISTINCT ON (kind) kind, version, granted, at FROM consents WHERE user_id = $1 ORDER BY kind, at DESC',
      [userId],
    )).map((r) => ({ kind: r.kind, version: r.version, granted: r.granted, at: iso(r.at) })),
});

/** Health-assistant answers that patients reported, newest first (for the admin to review). */
const assistantReports = (db: Db) => ({
  add: (userId: string, question: string, answer: string) =>
    db.query('INSERT INTO assistant_reports (user_id, question, answer) VALUES ($1, $2, $3)', [userId, question, answer]),
  recent: async (limit = 100) =>
    (await db.query<{ id: string; question: string; answer: string; at: Date }>(
      'SELECT id, question, answer, at FROM assistant_reports ORDER BY at DESC LIMIT $1', [limit],
    )).map((r) => ({ id: r.id, question: r.question, answer: r.answer, at: iso(r.at) })),
});

const rulebook = (db: Db) => ({
  get: async () => {
    const [r] = await db.query<{ rules: Rulebook; updated_at: Date }>('SELECT rules, updated_at FROM rulebook WHERE id = 1');
    return r ? { book: r.rules, updatedAt: iso(r.updated_at) } : null;
  },
  save: (book: Rulebook, userId: string) =>
    db.query(
      `INSERT INTO rulebook (id, rules, updated_by, updated_at) VALUES (1, $1, $2, now())
       ON CONFLICT (id) DO UPDATE SET rules = EXCLUDED.rules, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [json(book), isUuid(userId) ? userId : null],
    ),
  clear: () => db.query('DELETE FROM rulebook'),
});

// ---------------------------------------------------------------- finished visits (timing only)

/** Real visit lengths only: under 2 minutes is a mis-tap, over 90 a visit nobody closed. The engine learns by the same limits. */
const REAL = 'actual_min BETWEEN 2 AND 90';
const pct = (p: number) => `percentile_cont(${p}) WITHIN GROUP (ORDER BY actual_min)`;

const cases = (db: Db) => ({
  record: (clinicId: string, day: string, e: Entry & { times: { called: number; finished: number } }) =>
    db.query(
      `INSERT INTO case_log (clinic_id, day, entry_id, reason, source, urgent, late_moves, estimated_min, actual_min, waited_min, called_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT DO NOTHING`,
      [clinicId, day, e.id, e.reason, e.source, e.urgent, e.lateMoves, e.expectedMin, (e.times.finished - e.times.called) / 60_000,
        e.times.checkedIn ? (e.times.called - e.times.checkedIn) / 60_000 : null, new Date(e.times.called).toISOString()],
    ),
  /** The typical (median) and long (80th percentile) visit over the clinic's last 60 real cases of this reason. */
  lengths: async (clinicId: string, reason: Reason) =>
    (await db.one<{ n: number; median: number | null; p80: number | null }>(
      `SELECT count(*)::int AS n, ${pct(0.5)} AS median, ${pct(0.8)} AS p80
       FROM (SELECT actual_min FROM case_log WHERE clinic_id = $1 AND reason = $2 AND ${REAL} ORDER BY called_at DESC LIMIT 60) t`,
      [clinicId, reason],
    ))!,
  insights: async (clinicId: string, timeZone: string) => {
    const [reasons, hours, trend] = await Promise.all([
      db.query<{ reason: Reason; n: number; median: number; p80: number; close: number }>(
        `SELECT reason, count(*)::int AS n, ${pct(0.5)} AS median, ${pct(0.8)} AS p80,
           avg(CASE WHEN abs(actual_min - estimated_min) <= 5 THEN 1.0 ELSE 0 END)::float8 AS close
         FROM case_log WHERE clinic_id = $1 AND ${REAL} GROUP BY reason ORDER BY n DESC`, [clinicId]),
      db.query<{ hour: number; n: number }>(
        'SELECT extract(hour FROM called_at AT TIME ZONE $2)::int AS hour, count(*)::int AS n FROM case_log WHERE clinic_id = $1 GROUP BY 1 ORDER BY n DESC, hour LIMIT 3',
        [clinicId, timeZone]),
      db.one<{ recent: number | null; earlier: number | null }>(
        `SELECT ${pct(0.5)} FILTER (WHERE called_at > now() - interval '30 days') AS recent,
           ${pct(0.5)} FILTER (WHERE called_at <= now() - interval '30 days') AS earlier
         FROM case_log WHERE clinic_id = $1 AND ${REAL} AND called_at > now() - interval '60 days'`, [clinicId]),
    ]);
    return { reasons, hours, recentMin: trend?.recent ?? null, earlierMin: trend?.earlier ?? null };
  },
});

// ---------------------------------------------------------------- doctors asking to join

export interface JoinDetails {
  doctor: string; specialty: string; syndicateId: string; fee: number;
  clinic: string; area: string; address: string; deskPhone: string;
}
export interface JoinRequest { id: string; userId: string; details: JoinDetails; status: 'pending' | 'approved' | 'rejected'; createdAt: string }
type JoinRow = { id: string; user_id: string; details: JoinDetails; status: JoinRequest['status']; created_at: Date };
const toJoin = (r: JoinRow): JoinRequest => ({ id: r.id, userId: r.user_id, details: r.details, status: r.status, createdAt: iso(r.created_at) });

const joins = (db: Db) => ({
  /** False when this person already has a request waiting. */
  add: async (userId: string, d: JoinDetails) =>
    (await db.query('INSERT INTO join_requests (user_id, details) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id', [userId, json(d)])).length === 1,
  latest: async (userId: string) => {
    const r = await db.one<JoinRow>('SELECT * FROM join_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [userId]);
    return r && toJoin(r);
  },
  pending: async () =>
    (await db.query<JoinRow & { phone: string | null }>(
      `SELECT j.*, u.phone FROM join_requests j JOIN users u ON u.id = j.user_id WHERE j.status = 'pending' ORDER BY j.created_at`,
    )).map((r) => ({ ...toJoin(r), phone: r.phone })),
  /** Settle a waiting request; undefined when it was already settled, so two taps never make two clinics. */
  decide: async (id: string, status: 'approved' | 'rejected') => {
    const r = await db.one<JoinRow>(`UPDATE join_requests SET status = $2, decided_at = now() WHERE id = $1 AND status = 'pending' RETURNING *`, [id, status]);
    return r && toJoin(r);
  },
  setClinic: (id: string, clinicId: string) => db.query('UPDATE join_requests SET clinic_id = $2 WHERE id = $1', [id, clinicId]),
});

// ---------------------------------------------------------------- errors and usage

const KEPT_ERRORS = 200;
/** Long digit runs (phone numbers, ids) are blanked: no personal data here, and repeats of one problem share a row. */
const blank = (s: string, max: number) => s.replace(/\d{6,}/g, '#').slice(0, max);

const errors = (db: Db) => ({
  record: async (e: { source: 'server' | 'app'; message: string; stack?: string; place?: string }) => {
    const message = blank(e.message, 300), place = blank(e.place ?? '', 120);
    const key = createHash('sha256').update(`${e.source}|${place}|${message}`).digest('hex');
    await db.query(
      `INSERT INTO app_errors (key, source, message, stack, place) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (key) DO UPDATE SET count = app_errors.count + 1, last_at = now(), stack = EXCLUDED.stack`,
      [key, e.source, message, blank(e.stack ?? '', 2000), place],
    );
    await db.query('DELETE FROM app_errors WHERE key IN (SELECT key FROM app_errors ORDER BY last_at DESC OFFSET $1)', [KEPT_ERRORS]);
  },
  recent: async () =>
    (await db.query<{ key: string; source: string; message: string; stack: string; place: string; count: number; last_at: Date }>(
      'SELECT key, source, message, stack, place, count, last_at FROM app_errors ORDER BY last_at DESC LIMIT 50',
    )).map(({ last_at, ...r }) => ({ ...r, lastAt: iso(last_at) })),
  clear: () => db.query('DELETE FROM app_errors'),
});

const stats = (db: Db) => ({
  /** Dorak's own counts, from tables it already keeps (no tracking in the app). */
  week: async () =>
    (await db.one<{ users: number; newUsers: number; bookings: number; seen: number; clinics: number }>(
      `SELECT (SELECT count(*)::int FROM users WHERE deleted_at IS NULL) AS users,
         (SELECT count(*)::int FROM users WHERE deleted_at IS NULL AND created_at > now() - interval '7 days') AS "newUsers",
         count(*)::int AS bookings, (count(*) FILTER (WHERE status = 'done'))::int AS seen, count(DISTINCT clinic_id)::int AS clinics
       FROM bookings WHERE day > current_date - 7 AND day <= current_date`,
    ))!,
});

const logs = (db: Db) => ({
  command: (l: { clinicId: string; day: string; actor: string; userId?: string; command: unknown; ok: boolean; error?: string }) =>
    db.query('INSERT INTO command_log (clinic_id, day, actor, user_id, command, ok, error) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
      l.clinicId, l.day, l.actor, l.userId && isUuid(l.userId) ? l.userId : null, json(l.command), l.ok, l.error ?? null,
    ]),
  delivery: (l: { clinicId?: string; phone: string; channel: string; text: string; status: 'sent' | 'failed' | 'skipped'; error?: string }) =>
    db.query('INSERT INTO delivery_log (clinic_id, phone, channel, text, status, error) VALUES ($1, $2, $3, $4, $5, $6)', [
      l.clinicId ?? null, l.phone, l.channel, l.text, l.status, l.error ?? null,
    ]),
  commandsFor: (clinicId: string, day: string) =>
    db.query<{ id: number; at: Date; actor: string; command: unknown; ok: boolean; error: string | null }>(
      'SELECT id, at, actor, command, ok, error FROM command_log WHERE clinic_id = $1 AND day = $2 ORDER BY id',
      [clinicId, day],
    ),
});

const webhooks = (db: Db) => ({
  /** True the first time an event id is seen (Meta retries deliveries). */
  firstSeen: async (id: string) =>
    (await db.query('INSERT INTO webhook_events (id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id', [id])).length === 1,
  /** True when the account is new to us. */
  addAccount: async (id: string) =>
    (await db.query('INSERT INTO wa_accounts (id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id', [id])).length === 1,
  accounts: async () => (await db.query<{ id: string }>('SELECT id FROM wa_accounts')).map((r) => r.id),
});

export interface FollowUp { userId: string; name: string; phone: string | null; due: string; reminded: boolean; booked: boolean }

/** `booked`: they have a visit from a week before that day on, so there is nothing to remind them of. */
const followups = (db: Db) => ({
  set: (f: { clinicId: string; userId: string; name: string; setDay: string; due: string }) =>
    db.query(
      `INSERT INTO followups (clinic_id, user_id, for_name, set_day, due) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (clinic_id, user_id, for_name) DO UPDATE SET set_day = EXCLUDED.set_day, due = EXCLUDED.due, reminded_at = NULL`,
      [f.clinicId, f.userId, f.name, f.setDay, f.due],
    ),
  remove: (clinicId: string, userId: string, name: string) =>
    db.query('DELETE FROM followups WHERE clinic_id = $1 AND user_id = $2 AND for_name = $3', [clinicId, userId, name]),
  list: async (clinicId: string, from: string, to: string): Promise<FollowUp[]> =>
    (await db.query<{ user_id: string; for_name: string; phone: string | null; due: string; reminded: boolean; booked: boolean }>(
      `SELECT f.user_id, f.for_name, u.phone, f.due, f.reminded_at IS NOT NULL AS reminded, EXISTS (
         SELECT 1 FROM bookings b WHERE b.user_id = f.user_id AND b.clinic_id = f.clinic_id AND b.name = f.for_name
           AND b.day > f.set_day AND b.day >= f.due - 7 AND b.status NOT IN ('cancelled', 'no_show')) AS booked
       FROM followups f JOIN users u ON u.id = f.user_id
       WHERE f.clinic_id = $1 AND f.due BETWEEN $2 AND $3 AND u.deleted_at IS NULL ORDER BY f.due, f.for_name`,
      [clinicId, from, to],
    )).map((r) => ({ userId: r.user_id, name: r.for_name, phone: r.phone, due: r.due, reminded: r.reminded, booked: r.booked })),
  /** True for the one caller that gets to send this reminder. */
  claim: async (clinicId: string, f: FollowUp) =>
    (await db.query(
      `UPDATE followups SET reminded_at = now() WHERE clinic_id = $1 AND user_id = $2 AND for_name = $3 AND due = $4 AND reminded_at IS NULL RETURNING due`,
      [clinicId, f.userId, f.name, f.due],
    )).length === 1,
});

export interface LiveToken { token: string; userId: string; entryId: string; platform: 'ios' | 'android' }

const live = (db: Db) => ({
  register: (t: LiveToken & { clinicId: string; day: string }) =>
    db.query(
      `INSERT INTO live_activity_tokens (token, user_id, clinic_id, day, entry_id, platform) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, clinic_id = EXCLUDED.clinic_id, day = EXCLUDED.day,
         entry_id = EXCLUDED.entry_id, platform = EXCLUDED.platform`,
      [t.token, t.userId, t.clinicId, t.day, t.entryId, t.platform],
    ),
  remove: (userId: string, token: string) => db.query('DELETE FROM live_activity_tokens WHERE user_id = $1 AND token = $2', [userId, token]),
  drop: (token: string) => db.query('DELETE FROM live_activity_tokens WHERE token = $1', [token]),
  dropEntry: (clinicId: string, day: string, entryId: string) =>
    db.query('DELETE FROM live_activity_tokens WHERE clinic_id = $1 AND day = $2 AND entry_id = $3', [clinicId, day, entryId]),
  forEvening: async (clinicId: string, day: string): Promise<LiveToken[]> =>
    (await db.query<{ token: string; user_id: string; entry_id: string; platform: 'ios' | 'android' }>(
      'SELECT token, user_id, entry_id, platform FROM live_activity_tokens WHERE clinic_id = $1 AND day = $2', [clinicId, day],
    )).map((r) => ({ token: r.token, userId: r.user_id, entryId: r.entry_id, platform: r.platform })),
});

export const makeRepos = (db: Db) => ({
  db,
  users: users(db),
  profiles: profiles(db),
  clinics: clinics(db),
  evenings: evenings(db),
  bookings: bookings(db),
  auth: auth(db),
  push: push(db),
  live: live(db),
  medicines: medicines(db),
  followups: followups(db),
  consents: consents(db),
  assistantReports: assistantReports(db),
  rulebook: rulebook(db),
  cases: cases(db),
  joins: joins(db),
  errors: errors(db),
  stats: stats(db),
  logs: logs(db),
  webhooks: webhooks(db),
});
export type Repos = ReturnType<typeof makeRepos>;
