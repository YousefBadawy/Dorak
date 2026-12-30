/**
 * Database schema as an ordered list of migrations. Each one runs once, in a transaction
 * (see migrate() in client.ts). Never edit a migration that has shipped: add a new one.
 *
 * Statements are split on ";\n", so keep every statement ending in a semicolon at the end of a
 * line and avoid function bodies that contain ";\n".
 *
 * Conventions
 *  - users.id is the patient id inside the engine (ClinicState.patients is keyed by it).
 *  - Clinic and doctor ids are TEXT so readable ids ("c-zamalek") and uuids both fit.
 *  - Lists that are always read whole (allergies, sessions, settings) are JSONB.
 *  - Secrets (OTP codes, refresh tokens) are only ever stored as hashes.
 */
export interface Migration {
  id: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: 'initial',
    sql: `
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT UNIQUE CHECK (phone ~ '^\\+[1-9][0-9]{6,14}$'),
  name TEXT NOT NULL DEFAULT '',
  is_admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE patient_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  birth_year INT CHECK (birth_year BETWEEN 1900 AND 2100),
  sex TEXT CHECK (sex IN ('female', 'male')),
  blood_type TEXT,
  allergies JSONB NOT NULL DEFAULT '[]',
  conditions JSONB NOT NULL DEFAULT '[]',
  medications JSONB NOT NULL DEFAULT '[]',
  emergency_contact TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE family_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  relation TEXT NOT NULL DEFAULT '',
  birth_year INT CHECK (birth_year BETWEEN 1900 AND 2100),
  allergies JSONB NOT NULL DEFAULT '[]',
  conditions JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX family_members_user ON family_members (user_id);

CREATE TABLE papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('prescription', 'lab', 'imaging', 'report', 'other')),
  title TEXT NOT NULL,
  date DATE NOT NULL,
  for_name TEXT NOT NULL DEFAULT '',
  storage_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX papers_user ON papers (user_id, date DESC);

CREATE TABLE clinics (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  desk_phone TEXT NOT NULL DEFAULT '',
  settings JSONB NOT NULL,
  sessions JSONB NOT NULL DEFAULT '[]',
  range_minutes INT NOT NULL DEFAULT 60 CHECK (range_minutes BETWEEN 15 AND 240),
  wa_phone_number_id TEXT UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE doctors (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  clinic_id TEXT NOT NULL UNIQUE REFERENCES clinics(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  specialty TEXT NOT NULL DEFAULT '',
  fee INT NOT NULL DEFAULT 0,
  phone TEXT NOT NULL DEFAULT '',
  rating NUMERIC(2,1) NOT NULL DEFAULT 0,
  reviews INT NOT NULL DEFAULT 0,
  years INT NOT NULL DEFAULT 0,
  credentials TEXT NOT NULL DEFAULT ''
);

CREATE TABLE staff (
  clinic_id TEXT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'secretary', 'doctor')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id, user_id, role)
);
CREATE INDEX staff_user ON staff (user_id);

CREATE TABLE evenings (
  clinic_id TEXT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  state JSONB NOT NULL,
  version INT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id, day)
);

CREATE TABLE bookings (
  clinic_id TEXT NOT NULL,
  day DATE NOT NULL,
  entry_id TEXT NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  live_code TEXT NOT NULL UNIQUE,
  token INT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  source TEXT NOT NULL,
  range_start TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id, day, entry_id),
  FOREIGN KEY (clinic_id, day) REFERENCES evenings(clinic_id, day) ON DELETE CASCADE
);
CREATE INDEX bookings_user ON bookings (user_id, day DESC);

CREATE TABLE visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  clinic_id TEXT NOT NULL,
  day DATE NOT NULL,
  entry_id TEXT NOT NULL,
  date DATE NOT NULL,
  doctor TEXT NOT NULL,
  for_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT,
  waited_min INT,
  duration_min INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (clinic_id, day, entry_id)
);
CREATE INDEX visits_user ON visits (user_id, date DESC);

CREATE TABLE otp_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  channel TEXT NOT NULL DEFAULT 'none',
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX otp_codes_phone ON otp_codes (phone, created_at DESC);

CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX refresh_tokens_user ON refresh_tokens (user_id);

CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_user ON push_tokens (user_id);

CREATE TABLE consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  version TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX consents_user ON consents (user_id, kind, at DESC);

CREATE TABLE command_log (
  id BIGSERIAL PRIMARY KEY,
  clinic_id TEXT NOT NULL,
  day DATE NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor TEXT NOT NULL,
  user_id UUID,
  command JSONB NOT NULL,
  ok BOOLEAN NOT NULL,
  error TEXT
);
CREATE INDEX command_log_evening ON command_log (clinic_id, day, id);

CREATE TABLE delivery_log (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  clinic_id TEXT,
  phone TEXT NOT NULL,
  channel TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT
);
CREATE INDEX delivery_log_phone ON delivery_log (phone, at DESC);

CREATE TABLE webhook_events (
  id TEXT PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 2,
    name: 'patient_vitals_and_reminders',
    sql: `
ALTER TABLE patient_profiles ADD COLUMN vitals JSONB NOT NULL DEFAULT '[]';
ALTER TABLE patient_profiles ADD COLUMN reminders JSONB NOT NULL DEFAULT '[]';
`,
  },
  {
    id: 3,
    name: 'doctor_photo',
    sql: `ALTER TABLE doctors ADD COLUMN photo_url TEXT;`,
  },
  {
    id: 4,
    name: 'clinic_location',
    sql: `
ALTER TABLE clinics ADD COLUMN lat DOUBLE PRECISION;
ALTER TABLE clinics ADD COLUMN lng DOUBLE PRECISION;
`,
  },
  {
    id: 5,
    name: 'live_activity_tokens',
    // one row per device showing a booking outside the app (iOS Live Activity, Android live notification)
    sql: `
CREATE TABLE live_activity_tokens (
  token TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  clinic_id TEXT NOT NULL,
  day TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX live_activity_tokens_evening ON live_activity_tokens (clinic_id, day);
CREATE INDEX live_activity_tokens_user ON live_activity_tokens (user_id);
`,
  },
  {
    id: 6,
    name: 'visit_rating',
    sql: `ALTER TABLE visits ADD COLUMN rating SMALLINT CHECK (rating BETWEEN 1 AND 5);`,
  },
  {
    id: 7,
    name: 'medicines_and_dose_logs',
    // Medicines (and doctors' home-plan measurements) move out of the profile JSON into their own
    // tables: one row per medicine, one row per dose taken or skipped, one row per alert sent.
    sql: `
CREATE TABLE medicines (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  for_name TEXT,
  name TEXT NOT NULL,
  dose TEXT NOT NULL DEFAULT '',
  form TEXT NOT NULL DEFAULT 'tablet',
  times JSONB NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  vital TEXT,
  by_name TEXT,
  by_clinic TEXT,
  from_day TEXT,
  until_day TEXT,
  sent_at BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX medicines_user ON medicines (user_id);
CREATE INDEX medicines_clinic ON medicines (by_clinic);
CREATE TABLE dose_logs (
  medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('taken', 'skipped')),
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (medicine_id, slot)
);
CREATE TABLE dose_alerts (
  medicine_id TEXT NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  channel TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (medicine_id, slot)
);
INSERT INTO medicines (id, user_id, for_name, name, dose, times, active, vital, by_name, by_clinic, from_day, until_day, sent_at)
  SELECT r->>'id', p.user_id, r->>'forName', coalesce(r->>'name', ''), coalesce(r->>'dose', ''), r->'times',
    coalesce((r->>'active')::boolean, true), r->>'vital', r->>'by', r->>'byClinic', r->>'from', r->>'until', (r->>'sentAt')::bigint
  FROM patient_profiles p, jsonb_array_elements(p.reminders) r
  WHERE r->>'id' IS NOT NULL AND jsonb_typeof(r->'times') = 'array'
  ON CONFLICT (id) DO NOTHING;
INSERT INTO dose_logs (medicine_id, slot, status)
  SELECT r->>'id', t, 'taken'
  FROM patient_profiles p, jsonb_array_elements(p.reminders) r, jsonb_array_elements_text(coalesce(r->'taken', '[]'::jsonb)) t
  WHERE EXISTS (SELECT 1 FROM medicines m WHERE m.id = r->>'id' AND m.user_id = p.user_id)
  ON CONFLICT DO NOTHING;
UPDATE patient_profiles SET reminders = '[]'::jsonb;
`,
  },
  {
    id: 8,
    name: 'assistant_reports',
    // A health-assistant answer a patient flagged as wrong or offensive, with the message it answered.
    // The chat itself is never stored; only what a patient chooses to report (Google Play asks AI apps for this).
    sql: `
CREATE TABLE assistant_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 9,
    name: 'paper_files',
    // The photo or PDF of a paper (prescription, lab result), uploaded by the patient. Deleting the
    // paper or the account deletes it.
    // shortcut: files live in the database; move them to object storage once they pass a few GB in total.
    sql: `
CREATE TABLE paper_files (
  paper_id UUID PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  size INT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 10,
    name: 'rulebook',
    // The rules both assistants follow, edited by admins. One row; no row means the starting rules in rulebook.ts.
    sql: `
CREATE TABLE rulebook (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  rules JSONB NOT NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 11,
    name: 'case_log',
    // One row per finished visit from every channel, for the wait estimates. Timing only: no names, phones or notes.
    // Starts with every finished visit still held in the saved evenings.
    sql: `
CREATE TABLE case_log (
  clinic_id TEXT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  entry_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  source TEXT NOT NULL,
  urgent BOOLEAN NOT NULL,
  late_moves INT NOT NULL,
  estimated_min REAL NOT NULL,
  actual_min REAL NOT NULL,
  waited_min REAL,
  called_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (clinic_id, day, entry_id)
);
CREATE INDEX case_log_recent ON case_log (clinic_id, reason, called_at DESC);
INSERT INTO case_log (clinic_id, day, entry_id, reason, source, urgent, late_moves, estimated_min, actual_min, waited_min, called_at)
  SELECT e.clinic_id, e.day, v->>'id', v->>'reason', v->>'source', coalesce((v->>'urgent')::boolean, false), coalesce((v->>'lateMoves')::int, 0),
    (v->>'expectedMin')::real,
    ((v->'times'->>'finished')::float8 - (v->'times'->>'called')::float8) / 60000,
    ((v->'times'->>'called')::float8 - (v->'times'->>'checkedIn')::float8) / 60000,
    to_timestamp((v->'times'->>'called')::float8 / 1000)
  FROM evenings e, jsonb_each(e.state->'entries') AS x(k, v)
  WHERE v->>'status' = 'done' AND v->'times'->>'called' IS NOT NULL AND v->'times'->>'finished' IS NOT NULL
  ON CONFLICT DO NOTHING;
`,
  },
  {
    id: 12,
    name: 'join_requests',
    // A doctor asking to list their clinic. An admin checks the syndicate number, then approves or rejects.
    sql: `
CREATE TABLE join_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  details JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  clinic_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX join_requests_one_pending ON join_requests (user_id) WHERE status = 'pending';
`,
  },
  {
    id: 13,
    name: 'app_errors',
    // Crashes and failures of the server and the app, one row per distinct problem with a count.
    sql: `
CREATE TABLE app_errors (
  key TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  message TEXT NOT NULL,
  stack TEXT NOT NULL DEFAULT '',
  place TEXT NOT NULL DEFAULT '',
  count INT NOT NULL DEFAULT 1,
  first_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 14,
    name: 'wa_accounts',
    // Our WhatsApp Business account, learned from Meta's webhooks: a token does not always say which it is for.
    sql: `
CREATE TABLE wa_accounts (
  id TEXT PRIMARY KEY,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 15,
    name: 'evening_report',
    // When the doctor was told their report for this evening is ready (told once).
    sql: `ALTER TABLE evenings ADD COLUMN reported_at TIMESTAMPTZ;`,
  },
  {
    id: 16,
    name: 'followups',
    // The day a doctor asked a patient to come back. One open date per person and clinic; a new one replaces it.
    sql: `
CREATE TABLE followups (
  clinic_id TEXT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  for_name TEXT NOT NULL,
  set_day DATE NOT NULL,
  due DATE NOT NULL,
  reminded_at TIMESTAMPTZ,
  PRIMARY KEY (clinic_id, user_id, for_name)
);
`,
  },
  {
    id: 17,
    name: 'google_review_link',
    sql: `ALTER TABLE doctors ADD COLUMN review_url TEXT;`,
  },
  {
    id: 18,
    name: 'deposits',
    // {amount, payTo}; null is off, which is how every clinic starts
    sql: `ALTER TABLE doctors ADD COLUMN deposit JSONB;`,
  },
];
