# Releasing Dorak

From a working repo to real clinics and both app stores. Do the steps in order. Commands are for PowerShell on
Windows unless marked otherwise.

Before you start, open [ACCOUNTS.md](ACCOUNTS.md) and start the slow sign-ups (company, Meta, Play, Apple, SMS
sender ID, lawyer). They run in the background while you do steps 1–4.

---

## 1. Check the code

```powershell
npm install
npm run typecheck
npm test
```

All tests must pass. The API tests run against a real Postgres engine (PGlite) in memory.

## 2. Put the server online

The server is one Docker image (API + web app) next to PostgreSQL.

1. Get a Linux VM (2 vCPU / 2 GB RAM is plenty to start) with Docker installed, and point DNS at it:
   `api.your-domain` → the VM's IP (and `your-domain` too if the same server hosts the web app).
2. On the VM:
   ```bash
   git clone <your repo> dorak && cd dorak
   cp .env.docker.example .env      # then fill it in (see ACCOUNTS.md for each value)
   docker compose up -d --build
   docker compose logs -f api       # wait for "Dorak API on :8787 · db: postgres"
   ```
   The API refuses to start in production if a required secret is missing, and the log says which one.
3. Add HTTPS. The simplest option is Caddy in front, which gets certificates automatically. `/etc/caddy/Caddyfile`:
   ```
   api.your-domain, your-domain {
     reverse_proxy 127.0.0.1:8787
   }
   ```
   Then set `API_PORT=127.0.0.1:8787` in `.env` so the API isn't exposed directly, and run `docker compose up -d` again.
4. Check it: `https://api.your-domain/api/health` should answer `{"ok":true,"db":"postgres",…}`.
5. **Backups.** Nightly `docker compose exec -T db pg_dump -U dorak dorak | gzip > /backups/dorak-$(date +%F).sql.gz`
   (cron), copied off the machine. Test a restore once before launch. Managed Postgres with point-in-time
   recovery is better still: set `DATABASE_URL` (and `DATABASE_SSL=true`) and drop the `db` service.

### Try it online for free (Render)

To use the real app from your phone without a computer left running, before you rent a server:

1. Push the repo to GitHub (private is fine) and create a free account at render.com.
2. Render dashboard → **New → Blueprint** → pick the repo. It reads [`render.yaml`](../render.yaml) and creates the
   server and a PostgreSQL database. When asked, enter `ADMIN_PHONES` and `REVIEW_PHONE` (both your own mobile
   number) and `REVIEW_CODE` (6 digits only you know: until WhatsApp or SMS is connected this code is your password
   for the admin console, so keep it private and clear both values afterwards).
3. Wait for the first deploy (about 5–10 minutes), then open the `https://….onrender.com` address it shows. Sign in
   with your number and the 6 digits: no message is sent. You land on the admin console; create a clinic (step 4 below).
4. Phone apps without a computer: GitHub → **Actions → Phone apps (cloud) → Run workflow**, paste that address, and
   download `Dorak-android-apk` (install on Android) and `Dorak-iphone-ipa` (install with Sideloadly) from the finished run.
   For store builds put the address in `apps/web/.env.native` as `VITE_API_URL` and build as in steps 5 and 6.

**No card? Railway instead.** Railway's 30-day trial needs no card (then about $5 a month on Hobby):
1. railway.com → sign in with GitHub → **New Project → Deploy from GitHub repo** → the repo. It builds the Dockerfile
   (see [`railway.json`](../railway.json)).
2. In the project: **+ Create → Database → PostgreSQL**.
3. The app's **Variables**: `NODE_ENV=production`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `JWT_SECRET` and `OTP_PEPPER`
   (two different random values, see ACCOUNTS.md), `ADMIN_PHONES`, `REVIEW_PHONE`, `REVIEW_CODE` as above.
4. **Settings → Networking → Generate Domain**, and name it `dorak-clinic` (the phone apps are built for
   `https://dorak-clinic.up.railway.app`; any other name: run the "Phone apps (cloud)" workflow with that address).

Limits of the free plan, so use it for testing only:
- The server sleeps after 15 minutes without visitors. The next visit takes about a minute, and timed messages
  ("will you make it?", medicine alerts) do not go out while it sleeps.
- The free database is deleted 30 days after it is created, and has no backups.
- Only your own number can sign in until WhatsApp or SMS is connected (step 3): everyone else needs a real code.
- Do not put real patients on it: see "Where to host" below.

Add other settings later under the service's **Environment** tab (for example `ANTHROPIC_API_KEY` for the health assistant).

**Run one API instance.** Commands are safe across several servers (each save checks the evening's version), but live
updates (Socket.IO) only reach phones connected to the same server. Before running more than one, add the
Socket.IO Redis adapter.

**Where to host.** Patient health data falls under Egypt's Personal Data Protection Law (151/2020). Hosting it outside
Egypt is a cross-border transfer that needs a licence from the Personal Data Protection Center. Ask the lawyer (ACCOUNTS.md #12)
before choosing a region.

## 3. Connect WhatsApp

1. Meta for Developers → your app → WhatsApp → Configuration → Webhook:
   - Callback URL: `https://api.your-domain/webhooks/whatsapp`
   - Verify token: the value of `WA_VERIFY_TOKEN`
   - Subscribe to the **messages** field.
2. Set `WA_TOKEN` (system-user token with `whatsapp_business_messaging`), `WA_APP_SECRET`, `WA_PHONE_NUMBER_ID`
   (Dorak's own number, used for login codes) and the template names. Restart: `docker compose up -d`.
3. Submit the two templates in ACCOUNTS.md and wait for approval.
4. Each clinic gets its own WhatsApp number in the same WhatsApp Business Account. Put its **phone number ID** on
   the clinic in the admin console. Messages to that number go to that clinic's evening.
5. Test: from your phone, send "book" to a clinic's number. The assistant should ask for the patient's name.

Webhook calls without a valid `X-Hub-Signature-256` are refused, and Meta's retries of the same message are ignored.

Waiting on Meta's verification? A small pilot can run on a spare SIM through a self-hosted OpenWA
gateway (`WA_PROVIDER=openwa`). It is unofficial and the number can be banned: see
[WHATSAPP-TRIAL.md](WHATSAPP-TRIAL.md). Check `/api/health` before launch: `"whatsapp"` must say
`cloud` (or `openwa` during a trial). `mock` means messages are only logged, and the API warns about it at startup.

## 4. First admin and the first clinic

1. Put your number in `ADMIN_PHONES` and restart.
2. Open `https://your-domain`, sign in with your phone. You'll land on the admin console.
3. **New clinic**: name, area, address, doctor, fee, and the WhatsApp phone number ID. Then set the opening hours and
   the size of each booking range.
4. **Add staff** by phone number: the secretary (desk) and the doctor. They sign in with the same number and land on
   their screen. Add the clinic's owner as **Owner** so they can change hours and staff themselves.
5. Do a full evening on a test clinic: book from the app and from WhatsApp, check in, call, finish, push back, and a no-show.

## 5. Android release

One time:
1. Create the upload key: `keytool -genkeypair -v -keystore dorak-upload.jks -alias dorak -keyalg RSA -keysize 2048 -validity 10000`
   in `apps/web/android/`, then copy `keystore.properties.example` to `keystore.properties` and fill in the passwords.
   Back up both (ACCOUNTS.md → secrets).
2. Push notifications (optional for the first release): put Firebase's `google-services.json` in `apps/web/android/app/`,
   set `FCM_SERVICE_ACCOUNT_JSON` on the server, and `VITE_PUSH=on` below. Without it, Android users get their
   updates on WhatsApp.
3. Play Console: create the app (`app.dorak.clinic`), then fill in **App content** with
   [docs/store/google-play.md](store/google-play.md) and the listing with [listing.en.md](store/listing.en.md) and
   [listing.ar.md](store/listing.ar.md). Graphics are in `apps/web/store/`.

Every release:
```powershell
Copy-Item apps/web/.env.native.example apps/web/.env.native   # first time only: set VITE_API_URL=https://api.your-domain
npm run version:bump --workspace @dorak/web                  # or: -- patch / minor
npm run mobile:sync
cd apps/web/android
.\gradlew bundleRelease
```
Upload `apps/web/android/app/build/outputs/bundle/release/app-release.aab` to **Internal testing**, install it from the
Play link on a real phone, then promote it to Production.

`npm run mobile:sync` refuses to build without an `https` `VITE_API_URL`, and the store build contains no demo or
development code.

## 6. iOS release (needs a Mac)

1. On the Mac: `npm install`, create `apps/web/.env.native`, `npm run version:bump --workspace @dorak/web` (if not
   already done for this release), `npm run mobile:sync`, then `npm run cap:open:ios --workspace @dorak/web`.
2. Xcode → target **App** → Signing & Capabilities: choose your team. The bundle id is `app.dorak.clinic`.
3. Product → Archive → Distribute App → App Store Connect → Upload.
4. App Store Connect: fill in App Privacy from [docs/store/apple.md](store/apple.md), the listing from the listing
   files, screenshots, and the review notes with the review account. TestFlight first, then submit.

Already done in the project: the privacy manifest (`PrivacyInfo.xcprivacy`), `ITSAppUsesNonExemptEncryption=false`,
icons and splash, and the Push Notifications capability. For iPhone push set the `APNS_*` values on the server (see
docs/store/apple.md); without them iPhone users get updates on WhatsApp.

## 7. Store review account

Reviewers can't receive your SMS. Set on the server:
```
REVIEW_PHONE=+2010XXXXXXXX   # a number you control
REVIEW_CODE=123456           # any 6 digits
```
That number then signs in with that code, and no message is sent. Put both in the review notes of both stores. Make
sure a clinic with open hours exists so the reviewer can book. The review number must not be an admin or a staff
number: anyone who reads the review notes can sign in as it.

## 8. Before you announce it

- [ ] Lawyer-approved privacy policy and terms; every `[PLACEHOLDER]` in `apps/web/src/surfaces/Legal.tsx` replaced.
- [ ] Arabic listing and legal summaries reviewed by a native speaker.
- [ ] Real-device test on a cheap Android phone and an iPhone: login, booking, live updates, push (or WhatsApp),
      account deletion.
- [ ] Backups running and a restore tested.
- [ ] `ADMIN_PHONES` contains only your team. Remove the review account after approval if you like.
- [ ] Uptime check on `https://api.your-domain/api/health` (e.g. UptimeRobot) and someone who gets the alert.
- [ ] The secretary and the doctor of the first clinic trained on a test evening.

## Known gaps (next work)

- **Deposits are confirmed by hand**: the patient pays the clinic directly (InstaPay or wallet) and the desk taps
  "Deposit received". Automatic payment needs a payment provider account, its fees and a refund rule. Deposits kept
  after a no-show are not in the doctor's income numbers, and a payment photo sent on WhatsApp is not read.
- **Papers' files**: photos and PDFs (8 MB each, 200 MB per patient) are stored in PostgreSQL, so they are in the
  nightly backup. Move them to object storage once they reach a few GB.
- **Arabic interface (RTL)**: messages already understand Egyptian Arabic; the screens are English.
- **Several API servers**: add the Socket.IO Redis adapter first (see step 2).
- **Live server**: Railway, Amsterdam (`europe-west4-drams3a`) for both the app and Postgres; keep them in the same region.
  A push does not deploy until the owner's GitHub account is linked in Railway (Dorak → Settings → Source → Enable);
  until then use **Deploy Latest Commit**. No database backups: Railway's need the Pro plan.
- **Monitoring**: logs go to stdout (`docker compose logs`). Crashes on the server and in the app are saved in the database and listed under
  Admin → Errors (built in, no outside account). Nobody is alerted: look there, or add Sentry when there is a team.
- **Sign-in on the live server**: while `/api/health` shows `whatsapp: mock` and `sms: off`, production refuses to send
  codes (`otp_unavailable`) and only the store review number can sign in. Connect WhatsApp Cloud API or SMS before
  inviting patients.
- **Shared networks**: the limits count per network address: 30 sign-in codes an hour (`OTP_PER_IP_HOUR`) and 300
  requests a minute (`RATE_LIMIT_PER_MIN`). Many patients on one clinic Wi-Fi or one mobile-carrier address can reach
  them, so raise both for a launch day inside a clinic.
- **Live connections have no cap** and need no sign-in. 5,000 watchers on one clinic cost about 550 MB of memory and
  0.9 s per change. Add a cap per address if this is abused.
- **Size of an evening**: one clinic-day is a single JSON document rewritten on every action (about 250 kB at 120
  bookings, half of it the message log), so one clinic handles about 16 actions a second. Trim the message log first
  if that is ever too slow.
- **Old rows are never removed**: `command_log`, `delivery_log` and past evenings grow forever (about 25 MB for
  several thousand bookings).
- **Web download**: the first load is about 355 kB compressed, and the map adds 300 kB when first shown. The store
  apps carry these files inside, so this only affects the browser and Windows app.

### Launch check (5 December 2026)

Measured on a laptop with PostgreSQL in Docker and one server process; a small cloud server will be slower.

- 1,500 patients booking at 50 clinics, 150 at a time: all booked in 26 s, no failures, median under 0.7 s.
- 120 patients rushing one clinic, 40 at a time: 5 s in total, booking median 1.3 s.
- Doctor list with 104 clinics: about 600 requests a second (the list is built once and shared for
  `CLINIC_LIST_CACHE_MS`, 5 s by default).
- A desk action reaches 120 connected phones in 60 ms.
- The server stays up through a database restart and recovers by itself.
- About 120 security probes on a local production-mode server (forged tokens, one role or patient reaching another's
  data, uploads, hostile input, code guessing, floods): nothing got through. One bug found and fixed: a NUL
  character in any text gave a server error.
