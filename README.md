# dorak · your turn, on time

Live clinic queue for Egypt. Patients book a **time range** (app or WhatsApp), wait at home, and come when it's their turn. The secretary runs WhatsApp and app bookings from one desk; the doctor runs the evening from their phone.

```
packages/core   the clinic engine: queue rules, estimates, buffer, WhatsApp assistant (pure TypeScript, tested)
apps/api        server: Fastify + Socket.IO, PostgreSQL, phone login, WhatsApp webhook, push, admin (tested)
apps/web        one React app: patient, secretary desk, doctor, admin console, live link
                + android/ and ios/ native shells (Capacitor) for the store apps
docs/           RELEASE.md (how to ship), ACCOUNTS.md (what to sign up for), store/ (listings and privacy answers)
```

## Run it

Needs Node 22+.

```powershell
npm install
npm test                 # engine + API tests (the API tests use an in-memory Postgres)
npm run dev              # API on :8787 + web on :5173 → open http://localhost:5173
```

In development the API uses PGlite (Postgres in a folder, `apps/api/data/pg`), so there's nothing to install. Set
`DATABASE_URL` to use a real PostgreSQL. Copy `apps/api/.env.example` to `apps/api/.env` to change settings.

**Signing in during development:** enter any mobile number. The 6-digit code is shown on screen (and in the API log),
because development has no SMS. The demo clinic comes with two staff numbers:

| Number | Opens |
|---|---|
| `01000000010` | Secretary desk |
| `01000000020` | Doctor app |
| any number in `ADMIN_PHONES` | Admin console |
| any other number | Patient app |

`#whatsapp` (when signed in as the secretary) plays a patient chatting with the clinic on WhatsApp.

**Offline demo (no server):** `npm run dev:offline` runs the whole clinic in the browser with the studio and every
screen side by side (`#preview`). `npm run build:demo` writes it as a single HTML file. Neither is ever part of a store build.

**VS Code + live phone emulator:** see [VSCODE.md](VSCODE.md).

**Production:** see [docs/RELEASE.md](docs/RELEASE.md). In short: `docker compose up -d --build` (Postgres + API + web),
`npm run mobile:sync` for the store apps.

## What it does

| Area | Function |
|---|---|
| Booking | Time ranges, not fixed slots. Visit type (new problem, follow-up, results, procedure) and a short "what's the problem". Each type has an expected length with the doctor. |
| Buffer | Every hour keeps `bufferMinPerHour` minutes unsold (default 10) for late arrivals and urgent cases. Estimates add a `bufferPct` safety margin (default 10%). |
| Estimates | Doctor's arrival + remaining time of the patient in the room + expected length of everyone ahead, shown as a range. Visit lengths are learned per type from real visits (0.8 old + 0.2 new). |
| Check-in | **Secretary only** by default: the patient taps "I'm here" (app) or writes "وصلت" (WhatsApp) and the desk confirms. Switchable to "secretary or patient". |
| 30-minute check | When a booked patient is about 30 min away: "Will you make it?" with On my way / Push me back / Cancel. |
| Late rule | Anyone not checked in when their turn comes moves behind the patient being called; the desk gets an alert with **Call** and **Nudge on WhatsApp**. Three misses = no-show. |
| Push back | Patient swaps with the next person, max 2 per visit. |
| You're next | Heads-up to the patient and a desk alert when the next patient isn't checked in. |
| Doctor | I'm at the clinic / I'm running late (+10/15/30) → every patient is told. Now-with-you card: reason, problem, minutes in room vs planned, allergies and conditions. **Call the secretary** puts a red banner on the desk. |
| Desk | One inbox for WhatsApp + app (AI-handled threads marked), reply as the clinic, now-with-doctor, up next with reason/length/status, walk-in, urgent to the front, ranges with buffer bars, learned visit lengths, activity log, clinic rules. |
| WhatsApp assistant | Books end to end by chat (name → visit type → problem → range), understands Egyptian Arabic and English: arrived, on my way, late (keeps the place if the delay fits, otherwise pushes back), push back, cancel, "when is my turn". Unclear messages go to the desk. |
| Profile | Personal details, allergies, conditions, medications, family members (each with their own allergies), visit history, papers. |
| Live link | Public page from the WhatsApp message: place in line, estimate, "leave in X min". No names of other patients. |

## WhatsApp (Meta Cloud API)

Set in `apps/api/.env` (see `.env.example`):

```
WA_TOKEN=...               # permanent system-user token
WA_APP_SECRET=...          # verifies the X-Hub-Signature-256 of every webhook call
WA_PHONE_NUMBER_ID=...     # Dorak's own number (login codes); each clinic's number is set in the admin console
WA_VERIFY_TOKEN=...        # any string; same in Meta's webhook settings
WA_TEMPLATE=dorak_update   # approved utility template with one body variable, used outside the 24h window
WA_AUTH_TEMPLATE=dorak_login  # authentication template for login codes
```

Webhook URL: `https://<your-server>/webhooks/whatsapp`. Messages are routed to the clinic that owns the receiving
number. Without `WA_TOKEN` the API runs in simulator mode and `#whatsapp` plays the patient. Full setup:
[docs/RELEASE.md](docs/RELEASE.md) step 3.

**AI:** rules understand most replies. With `ANTHROPIC_API_KEY` set, unclear messages are labelled by Claude (intent only; it never writes replies, so the bot stays a booking assistant as WhatsApp's policy requires).

## Accounts and roles

Everyone signs in with their phone number and a one-time code (WhatsApp authentication template, SMS fallback). The
role comes from the database:

| Role | Can |
|---|---|
| Patient | Book for themselves and family, follow their place, "I'm here", push back, cancel, edit their health profile, delete their account |
| Secretary (desk) | Everything at their clinic: check-in, walk-ins, urgent cases, WhatsApp inbox, rules |
| Doctor | Arrived / late, call next, finish visit, call the secretary |
| Owner | Desk, plus the clinic's hours and staff |
| Admin (`ADMIN_PHONES`) | Create clinics and doctors, set WhatsApp numbers, everything |

Other patients only ever see token numbers. Access tokens last 15 minutes; refresh tokens rotate, and a reused one
signs that device family out.

## Next

See "Known gaps" in [docs/RELEASE.md](docs/RELEASE.md): iPhone push, paper uploads, a day picker for booking ahead,
the Arabic (RTL) interface, and Phase 2/3 (prescriptions with daily medicine reminders, video visits in the same queue).
