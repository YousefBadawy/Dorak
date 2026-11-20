# dorak · your turn, on time

Live clinic queue for Egypt. Patients book a **time range** (app or WhatsApp), wait at home, and come when it's their turn. The secretary runs WhatsApp and app bookings from one desk; the doctor runs the evening from their phone.

```
packages/core   the clinic engine: queue rules, estimates, buffer, WhatsApp assistant (pure TypeScript, tested)
apps/api        server: REST + live updates (Socket.IO), SQLite, WhatsApp Cloud API webhook, timed checks
apps/web        one web app, five surfaces: patient app, secretary desk, doctor app, WhatsApp simulator, live link
                + android/ and ios/ native shells (Capacitor) for the patient and doctor apps
```

## Run it

Needs Node 22+.

```bash
npm install
npm test                 # 18 engine tests
npm run dev              # API on :8787 + web on :5173 → open http://localhost:5173
```

**VS Code + live phone emulator:** see [VSCODE.md](VSCODE.md). `npm run emulator:android` (Android Emulator, Windows/Mac) or `npm run emulator:ios` (iOS Simulator, Mac) runs the native app with live reload: save a file and the phone updates.

Routes: `#/` studio · `#preview` phone preview for working (all screens side by side) · `#/patient` · `#/desk` · `#/doctor` · `#/whatsapp` · `#/live/<code>`.
Each surface works on its own device; open the desk on a tablet and the doctor app on a phone.

**No server at all:** `npm run build:demo` writes `apps/web/dist-demo/index.html`, a single file that runs the whole clinic in the browser (tabs stay in sync).

**Production-style:** `npm run build && npm start` serves the built web app from the API on one port.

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
WA_PHONE_NUMBER_ID=...
WA_VERIFY_TOKEN=...        # any string; same in Meta's webhook settings
WA_TEMPLATE=dorak_update   # approved utility template with one body variable, used outside the 24h window
```

Webhook URL: `https://<your-server>/webhooks/whatsapp`. Without these the API runs in simulator mode and the `#/whatsapp` screen plays the patient.

**AI:** rules understand most replies. With `ANTHROPIC_API_KEY` set, unclear messages are labelled by Claude (intent only; it never writes replies, so the bot stays a booking assistant as WhatsApp's policy requires).

## Roles and access

Set `DESK_TOKEN` and `DOCTOR_TOKEN` on the API. Staff clients send them as `Authorization: Bearer …` (web: `VITE_STAFF_TOKEN`). Patients can only act on their own bookings and profile and see the line anonymised. With no tokens set (development) everything is open.

## Before a real pilot

- Phone-number login (OTP) for patients and per-person staff accounts instead of shared tokens.
- Multi-clinic and multi-evening data model in Postgres (the engine already takes one clinic-evening as input).
- Push notifications (FCM) for app users; WhatsApp stays the fallback.
- Hosting in Egypt or a licensed transfer, and written consent screens (Law 151/2020).
- Arabic interface (RTL); messages already understand Arabic.
- Phase 2: digital prescriptions → daily medicine reminders; Phase 3: video visits in the same queue.
