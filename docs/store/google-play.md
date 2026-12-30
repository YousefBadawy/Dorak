# Google Play: Data safety, health apps and other declarations

Answers that match what the code does today. Re-check them whenever a feature changes data handling
(video visits, analytics, …). Play Console → App content.

## Data safety

**Does your app collect or share any of the required user data types?** Yes.
**Is all of the user data collected by your app encrypted in transit?** Yes (HTTPS only; `allowMixedContent: false`).
**Do you provide a way for users to request that their data is deleted?** Yes: in the app (Profile → Delete my account) and at `https://[your-domain]/#delete-account`.

| Data type (Play category) | Collected | Shared* | Optional? | Purposes |
|---|---|---|---|---|
| Personal info → Name | Yes | No | Required | App functionality, Account management |
| Personal info → Phone number | Yes | No | Required | App functionality, Account management, Fraud prevention & security (sign-in limits) |
| Health and fitness → Health info | Yes | No | Optional (allergies, conditions, medications, medicine reminders, home vitals such as blood pressure and sugar, visit reason, symptoms written to the health assistant) | App functionality |
| Messages → Other in-app messages | Yes (WhatsApp messages to the clinic, visit notes; health-assistant messages are processed to answer and not stored, except an answer the user reports) | No | Optional | App functionality |
| App activity → Other user-generated content | Yes (family members, paper titles) | No | Optional | App functionality |
| Photos and videos → Photos | Yes (photos of papers the user adds: prescriptions, lab results, scans) | No | Optional | App functionality |
| Files and docs | Yes (PDF papers the user adds) | No | Optional | App functionality |
| Financial info → Purchase history | Yes, declared to be safe (the amount paid at the clinic, typed in by the secretary; the app takes no payments) | No | Required | App functionality |
| Device or other IDs | Yes (push token) | No | Optional (only if notifications allowed) | App functionality |
| Location → Approximate location | Yes, processed ephemerally: the exact position stays on the phone and is never stored on our server; the map provider (OpenFreeMap) serves map tiles for the area on screen | No | Optional (only while the live-turn map is open, and only if allowed) | App functionality |
| App info and performance → Crash logs | Yes (the error and the screen's name, no name, number or account; kept on our own server) | No | Required | App functionality |

\*“Shared” in Play’s sense excludes service providers processing on our behalf and data the user asks us to send to a
third party. Sending the profile to the clinic the user books is a user-initiated transfer to provide the service, so it is
not “sharing”. Service providers (hosting, Meta WhatsApp, SMS provider, Firebase, Anthropic or Groq for message intent, the
health assistant's answers and, with the same consent, visit-length estimates from the booking note) process data on our behalf.

Not collected: precise location on our servers, contacts, other photos or files (only the papers the user picks), calendar, payment info or other financial info, web browsing, app interactions/analytics,
advertising ID.

Ephemeral processing: only for approximate location (above). Everything else is processed and stored.

## Health apps declaration

Play Console → App content → Health apps.
- **Does your app have health features?** Yes.
- Categories to tick: **Medical: Appointment booking / clinic management**, **Health records (patient’s own)**, **Medication and treatment management** (daily reminders) and **Telehealth** (video visits).
- Video visits open in the configured video provider (`VITE_VIDEO_BASE_URL`); before release, name that provider in the privacy policy and, if it records or stores calls, declare it here.
  Do not tick diagnosis, treatment, medical device, clinical decision support or medication management.
- The health assistant (AI) gives general guidance on how soon to be seen and which kind of doctor to book. If Play's form
  offers **Medical reference and education**, tick it for this feature. It does not diagnose or prescribe.
- The app is **not** a medical device, does not diagnose or treat, and says so in the listing and the terms.
- Health Connect: not used.

## AI-generated content

The health assistant's answers are written by an AI model, so Play's AI-Generated Content policy applies:
- **In-app reporting:** every model answer has **Report this answer**; reports appear in the admin console under
  “Reported assistant answers”. Review them regularly.
- The assistant is instructed not to diagnose or prescribe, fixed rules add a “call 123” card for warning signs, and each
  patient agrees in the chat before the first message.

## Location permission

The manifest asks for `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION` (foreground only, no background location).
They are requested from the live-turn screen after an in-app explanation, to show the patient’s distance to the clinic
and when to leave home. The app works if refused. No background-location declaration is needed.

## Other App content items

| Item | Answer |
|---|---|
| Privacy policy | `https://[your-domain]/#privacy` |
| Ads | No ads |
| App access | Restricted: give the review phone and fixed code (docs/RELEASE.md → “Store review account”) |
| Content rating (IARC) | Reference / Medical; no violence, no user-to-user interaction, no purchases → Everyone |
| Target audience | 18+ (parents book for children; children don’t hold accounts) |
| News app | No |
| COVID-19 contact tracing | No |
| Government app | No |
| Financial features | No |
| Account deletion | In app + URL above |
| Permissions: POST_NOTIFICATIONS | Visit updates (“your turn is near”) |

## Release checklist (Play)

1. `apps/web/.env.native` with `VITE_API_URL=https://api.[your-domain]`.
2. `npm run version:bump --workspace @dorak/web` (every upload needs a higher versionCode).
3. `npm run mobile:sync`
4. `cd apps/web/android` then `.\gradlew bundleRelease` (needs `android/keystore.properties`).
5. Upload `app/build/outputs/bundle/release/app-release.aab` to Internal testing first, then Production.
6. Enrol in Play App Signing (default): Google holds the app signing key; your keystore is the upload key.
