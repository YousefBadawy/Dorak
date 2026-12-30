# Apple: App Privacy answers and review notes

App Store Connect → App Privacy. These answers match `apps/web/ios/App/App/PrivacyInfo.xcprivacy`;
change both together.

## Data used to track you

None. dorak does not track users across apps or websites (no ads, no analytics SDKs, no IDFA).

## Data linked to you

| Apple data type | Collected | Use | Linked | Tracking |
|---|---|---|---|---|
| Contact Info → Name | Yes | App Functionality | Yes | No |
| Contact Info → Phone Number | Yes | App Functionality | Yes | No |
| Health & Fitness → Health | Yes (allergies, conditions, medications, medicine reminders, home vitals such as blood pressure and sugar, visit reason, symptoms written to the health assistant; optional) | App Functionality | Yes | No |
| User Content → Photos or Videos | Yes (photos of papers the user adds: prescriptions, lab results, scans; optional, only the user can open them) | App Functionality | Yes | No |
| User Content → Other User Content | Yes (family members, paper titles and PDF files the user adds, messages to the clinic, health-assistant messages: sent to our AI provider to answer and not stored by us, except an answer the user reports) | App Functionality | Yes | No |
| Purchases → Purchase History | Yes, declared to be safe (the amount paid at the clinic, typed in by the secretary; the app takes no payments and never sees a card) | App Functionality | Yes | No |
| Identifiers → Device ID | Yes (push token, when notifications are allowed) | App Functionality | Yes | No |

## Data not linked to you

| Apple data type | Collected | Use | Linked | Tracking |
|---|---|---|---|---|
| Location → Coarse Location | Yes, declared to be safe: only while the live-turn map is open and the patient allowed it. The exact position never leaves the phone and is never stored on our server; the map provider (OpenFreeMap) serves map tiles for the area on screen, which reveals a rough area | App Functionality | No | No |
| Diagnostics → Crash Data | Yes (the error and the screen's name, no name, number or account; kept on our own server) | App Functionality | No | No |

Not collected: precise location, contacts, browsing, search, payment or credit info, usage data, sensitive info beyond health, emails or messages from other apps.

## Other App Store Connect settings

| Item | Answer |
|---|---|
| Export compliance | `ITSAppUsesNonExemptEncryption = false` is in Info.plist (HTTPS only), so no questions on upload |
| Age rating | Answer the questionnaire again now that the app has an AI health assistant: it asks about medical topics and about AI chat features, so expect a rating above 4+ |
| Sign-in required | Yes: give the review phone and code (docs/RELEASE.md → “Store review account”) |
| Location permission | “When In Use” only (`NSLocationWhenInUseUsageDescription`), asked from the live-turn screen after an in-app explanation; the app works if refused |
| Account deletion | Profile → Delete my account (guideline 5.1.1(v)) |
| Health data | Stored on our servers, not in HealthKit; not used for advertising (guideline 5.1.3) |
| Medical apps (1.4.1) | The app books visits and shows queue estimates; it does not diagnose, dose or measure. The health assistant (an AI model) only helps judge how soon to be seen and which kind of doctor to book, shows “call 123” for warning signs from fixed rules, says it is not a diagnosis, and asks for consent before the first message. Say so in the review notes |
| Sharing data with third-party AI (guideline 5.1.2(i) when this was written; check the current text) | Health-assistant messages go to the AI provider (Groq, or Anthropic when its key is set) to write the answer; after that same permission, the booking note (problem only, no name or number) goes to it to estimate the visit length. The app says so and asks permission in the chat before the first message; the privacy policy names the provider |
| Privacy policy URL | `https://[your-domain]/#privacy` |
| Support URL | `https://[your-domain]/` |

## Push notifications on iPhone

The iPhone app registers its Apple (APNs) token, and the server sends notifications straight to Apple with the
same .p8 key as the lock-screen live status. No Firebase on iOS. To turn it on:
1. Apple Developer → Keys → create an APNs key (.p8), then set `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY_P8`,
   `APNS_BUNDLE_ID=app.dorak.clinic` and `APNS_ENV` (`sandbox` for Xcode builds, `production` for TestFlight and the
   App Store) on the server.
2. Xcode → Signing & Capabilities: the **Push Notifications** capability is already in `App.entitlements`; make sure
   your App ID has it enabled (automatic signing does this).
3. Build with `VITE_PUSH=on` in `apps/web/.env.native`.
Anyone without a push token (or when APNs isn't set) still gets every update on WhatsApp.

## Release checklist (iOS, needs a Mac with Xcode)

1. `apps/web/.env.native` with the https API URL; `npm run version:bump --workspace @dorak/web`.
2. `npm run mobile:sync`, then `npm run cap:open:ios --workspace @dorak/web`.
3. Xcode → Signing & Capabilities: your team, bundle id `app.dorak.clinic`.
4. Product → Archive → Distribute App → App Store Connect. Then TestFlight, then submit for review.
