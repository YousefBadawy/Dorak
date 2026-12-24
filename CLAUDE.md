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
- `apps/api`: Fastify + Socket.IO on PostgreSQL (`pg` with `DATABASE_URL`, PGlite otherwise).
  - `db/schema.ts` (migrations, append only), `db/repos.ts` (all SQL), `db/client.ts`.
  - `evenings.ts`: the evening service (per clinic-day mutex, optimistic save, patient preload and adoption, projections).
  - `rulebook.ts`: the admin-edited rule book both AI assistants follow (table `rulebook`, starting rules in code, `/api/admin/rulebook`). It guides the AI; the engine still enforces the rules.
  - `auth/` (OTP, JWT, refresh rotation), `messaging/` (WhatsApp Cloud API, `openwa.ts` = trial-only unofficial gateway with numbered menus, SMS, FCM, notify; `WA_PROVIDER` picks one, see `docs/WHATSAPP-TRIAL.md`), `routes/`, `commands.ts` (zod and role rules).
  - `app.ts` exports `buildApp()`; `server.ts` only wires adapters and listens. Tests are in `apps/api/test` and use `fastify.inject` with PGlite.
- `apps/web`: React 18 + Vite with Capacitor 8 native shells in `android/` and `ios/` (targetSdk 36). Demo mode (`__DEMO__`, `#whatsapp`, `#preview`, Studio) is a dev tool only and must not appear in store builds.

## Product rules that must not be lost
- Only the secretary checks patients in. A patient can only say "I'm here".
- A new WhatsApp chat starts by asking the language (Arabic or English); every later message to that number uses it.
- Booking on WhatsApp asks the day, then the time. A full day is not offered; the chat never says "come back tomorrow". Patients are told when to expect their turn, never how long the visit is.
- The WhatsApp assistant books and checks people in. Rules come first; Claude (`claude-haiku-5-5`) is an optional fallback that only labels intent.
- 30 minutes before a patient's turn, ask "will you make it?". If they're late, ask them. The late rule: a patient who misses their turn moves behind the person being called, and 3 misses counts as a no-show. A patient can push back at most 2 times.
- The doctor can call the secretary. The secretary can call a late patient.
- Always keep a buffer: 10 unsold minutes per hour, plus a 10% margin on estimates.
- Record the patient's problem (reason and note) and estimate how long the visit will take. Visit lengths are learned per reason.
- Patients have a personal profile with family, allergies, papers and visit history.
- Future features: video visits, prescriptions, daily medication reminders.

## Status
The production backend plan (database, auth and API, client, store prep, tests and Docker, release guide) is done.
See `docs/RELEASE.md` for how to ship and its "Known gaps" list for the next work, and `docs/ACCOUNTS.md` for the
accounts Joe still has to create. Store answers live in `docs/store/` and must change together with
`ios/App/App/PrivacyInfo.xcprivacy` when data handling changes.

## Conventions
- TypeScript strict with `noUncheckedIndexedAccess`. The engine stays pure: no IO in `packages/core`.
- After a change, run `npm run typecheck` and `npm test`.
- Schema changes: add a new migration to `MIGRATIONS`; never edit one that has shipped.
- Dev sign-in: any phone; the code is shown on screen outside production. Demo clinic staff: 01000000010 (desk), 01000000020 (doctor).
- Dev: `npm run dev` (web on :5173, API on :8787). Open :5173, not :8787.
- Joe is on Windows. Give PowerShell-friendly commands.
