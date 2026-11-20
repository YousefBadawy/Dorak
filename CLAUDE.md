# Dorak (دورك) — notes for Claude Code

Doctor booking plus a live clinic queue for Egypt. Patients book a **time range** in the app or on WhatsApp, wait at home, and watch their live position. The secretary runs WhatsApp and app bookings in one place. The doctor runs the evening from a phone.

Owner: Joe. He wants the **real product** (real database, real login, store-ready Android and iOS), not demos or prototypes. He will add API keys and store accounts later, so leave clear placeholders in `.env.example` and never hard-code secrets.

## Layout (npm workspaces)
- `packages/core`: a pure TypeScript engine. `apply(state, cmd, now)` returns `{state, notices, ok, error, entryId}`.
  - `types.ts`: Command union, ClinicState, Profile.
  - `engine.ts`: queue rules.
  - `estimate.ts`: wait times, buffer, availability.
  - `assistant.ts`: WhatsApp intents in Egyptian Arabic and English.
  - `view.ts`: role views and the public live link.
  - `evening.ts` (new): build one day's evening from clinic config, with time-zone and DST-safe ranges.
  - `seed.ts`: demo data only.
  - Tests are in `packages/core/test` and run with `npm test`.
- `apps/api`: Fastify + Socket.IO. **This is being moved from node:sqlite to PostgreSQL.**
- `apps/web`: React 18 + Vite with Capacitor 8 native shells in `android/` and `ios/` (targetSdk 36). Demo mode (`__DEMO__`, `#whatsapp`, `#preview`, Studio) is a dev tool only and must not appear in store builds.

## Product rules that must not be lost
- Only the secretary checks patients in. A patient can only say "I'm here".
- The WhatsApp assistant books and checks people in. Rules come first; Claude (`claude-haiku-5-5`) is an optional fallback that only labels intent.
- 30 minutes before a patient's turn, ask "will you make it?". If they're late, ask them. The late rule: a patient who misses their turn moves behind the person being called, and 3 misses counts as a no-show. A patient can push back at most 2 times.
- The doctor can call the secretary. The secretary can call a late patient.
- Always keep a buffer: 10 unsold minutes per hour, plus a 10% margin on estimates.
- Record the patient's problem (reason and note) and estimate how long the visit will take. Visit lengths are learned per reason.
- Patients have a personal profile with family, allergies, papers and visit history.
- Future features: video visits, prescriptions, daily medication reminders.

## Current work: production backend (in order)
1. **Database (in progress).**
   - `apps/api/src/db/client.ts` is written. It runs `pg` when `DATABASE_URL` is set and PGlite otherwise, and includes the migration runner.
   - **Next:** write `apps/api/src/db/schema.ts`, exporting `MIGRATIONS: {id, name, sql}[]` with these tables:
     - users (uuid, phone E.164 unique, name, is_admin, deleted_at)
     - patient_profiles
     - family_members, papers, visits (unique by entry id)
     - clinics (settings jsonb, sessions jsonb, range_minutes, wa_phone_number_id)
     - doctors
     - staff (clinic_id, user_id, role: owner | secretary | doctor)
     - evenings (clinic_id, day, state jsonb, version; primary key on clinic_id + day; save with `UPDATE … WHERE version = $old`)
     - bookings projection (entry id, user_id, clinic, day, status, live_code)
     - otp_codes (hashed), refresh_tokens (hashed, family id for reuse detection)
     - push_tokens, consents, command_log, delivery_log
   - Then add repositories and replace `store.ts`.
2. **Auth and API.**
   - Phone OTP: 6 digits, sha256 + pepper, 5-minute expiry, attempt limit and rate limits. Send it with a WhatsApp authentication template, falling back to an SMS adapter. In dev the code is returned in the response.
   - JWT access token (15 min) plus rotating refresh tokens.
   - `ADMIN_PHONES` env marks admins when they log in.
   - Evening service: a per-clinic, per-day mutex. When a command touches a phone, load the patient's DB profile into `state.patients` first, and use user ids as patient ids. Project visits and bookings after each command.
   - Endpoints: clinic directory, `/me` profile, family, papers, visits, push tokens, consents, and `DELETE /me` (account deletion, required by both stores).
   - Admin: create a clinic, doctor, schedule and staff.
   - WhatsApp webhook: check the signature (`X-Hub-Signature-256` with `WA_APP_SECRET`) and route by `phone_number_id`.
   - FCM push adapter. Security: zod, @fastify/helmet, @fastify/rate-limit, a CORS allowlist.
   - Socket.IO rooms per clinic-day, authenticated with the JWT.
3. **Client.**
   - Login screen (phone, then OTP), then route by role (patient, secretary, doctor, admin).
   - Patient flow: clinic picker, booking, and profile from the API. Add an admin console.
   - Add privacy, terms and delete-account screens. Set `VITE_API_URL` for production.
4. **Store prep.**
   - Icons and splash screens; release signing through `keystore.properties`; versionCode.
   - iOS: PrivacyInfo.xcprivacy and `ITSAppUsesNonExemptEncryption=false`.
   - Store listings in English and Arabic; Play data safety and health-apps declaration; Apple App Privacy answers; edge-to-edge insets.
5. **Tests.** API integration tests with PGlite and `fastify.inject` covering auth, roles, booking persistence, reload after restart, the webhook and deletion. Add a Dockerfile and docker-compose (Postgres + API).
6. **Release guide** and an accounts checklist: Meta/WhatsApp Business, Google Play ($25), Apple Developer ($99/yr), domain, SMS provider, hosting.

## Conventions
- TypeScript strict with `noUncheckedIndexedAccess`. The engine stays pure: no IO in `packages/core`.
- After a change, run `npm run typecheck` and `npm test`.
- Dev: `npm run dev` (web on :5173, API on :8787). Open :5173, not :8787.
- Joe is on Windows. Give PowerShell-friendly commands.
