# Live status outside the app (iOS Live Activity, Android live notification)

The patient's place in line on the lock screen, in the Dynamic Island (iPhone 14 Pro and later) and as an
ongoing Android notification. It starts when the patient opens the visit screen, updates from the socket
while the app is open and from pushes when it is closed, and ends when the visit is done, cancelled or a
no-show. Patients can turn it off on the visit screen ("Show my turn on the lock screen").

## How it fits together

| Part | Where |
|---|---|
| What the widgets show (one JSON shape for both platforms and the pushes) | `packages/core/src/live.ts` → `liveContent()` |
| Device tokens | table `live_activity_tokens` (migration 5); `POST/DELETE /api/me/live-activity-tokens` |
| Updates after every saved change: at most 1 per patient per 30 s, stage changes (next / your turn) at once with high priority, `end` when the visit is over | `apps/api/src/messaging/live.ts` → `liveUpdates()` |
| iOS pushes: APNs `liveactivity` over HTTP/2 with a `.p8` key | `apnsLive()` |
| Android pushes: FCM data message `type: queue_update` | `fcmLive()` |
| JS bridge | `apps/web/src/lib/live.ts` → `useLiveActivity()` |
| iOS plugin + activity attributes (App target) | `ios/App/App/DorakLiveActivityPlugin.swift`, `DorakLiveAttributes.swift` |
| iOS widget extension sources | `ios/App/DorakLive/` |
| Android plugin, notification, FCM service | `android/app/src/main/java/app/dorak/clinic/` |

In development the API logs every update instead of sending it (`[live:mock] …`).

## Keys (`apps/api/.env`)

- `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY_P8`, `APNS_BUNDLE_ID` (`app.dorak.clinic`), `APNS_ENV` (`sandbox` for
  Xcode and TestFlight debug builds, `production` for the App Store). Create the key in Apple Developer →
  Keys → + → Apple Push Notifications service. Paste the `.p8` contents with `\n` for line breaks.
- Android uses the existing `FCM_SERVICE_ACCOUNT_JSON`, plus `google-services.json` in `android/app` and
  `VITE_PUSH=on` in the app build (see `docs/RELEASE.md`).

## One-time Xcode setup (on the Mac)

The App-target files are already in the project. The widget extension has to be added once in Xcode,
because a new target can't be created safely by hand:

1. `npx cap open ios`. Then File → New → Target → **Widget Extension**. Name it `DorakLive`, tick **Include
   Live Activity**, untick Configuration Intent, and Activate the scheme.
2. Delete the files Xcode generated in the new `DorakLive` group. Then drag in our
   `ios/App/DorakLive/DorakLiveWidget.swift`, `Info.plist` and the three `*.lproj` folders, with the target
   set to **DorakLive**.
3. Select `App/DorakLiveAttributes.swift` and, in the File inspector, tick **both** targets (App and DorakLive).
4. DorakLive target → General: set the deployment target to **iOS 16.2**. The bundle id must be
   `app.dorak.clinic.DorakLive`.
5. Signing & Capabilities, for **both** targets: add **App Groups** → `group.app.dorak.clinic`. The
   entitlement files are `App/App.entitlements` and `DorakLive/DorakLive.entitlements`. On the App target
   also add **Push Notifications**.
6. Build to a real iPhone.

`Info.plist` already has `NSSupportsLiveActivities` and `NSSupportsLiveActivitiesFrequentUpdates`.
Push-to-start (iOS 17.2+, starting the activity from the server before the app is opened) is not built.
Today the activity starts when the patient opens the visit screen.

## Testing on a real iPhone

The Dynamic Island doesn't appear in every simulator, and APNs only delivers to real devices.

1. Run the API with the APNs keys and `APNS_ENV=sandbox`. Point the app at it (`VITE_API_URL` in
   `.env.native`) and run from Xcode on the phone.
2. Sign in as a patient, book a slot, and open **My turn**. The activity appears on the lock screen; on
   iPhone 14 Pro and later it also appears in the island.
3. Lock the phone. From the desk (`01000000010`), check in or call other patients. Each move appears within
   30 s; becoming next and "It's your turn" appear at once, with a sound.
4. Finish or cancel the visit. The activity ends and disappears after 5 minutes.
5. The API log shows `live: ios:apns-sandbox …` at start. A 403 from APNs means the key, team or topic is
   wrong. A 410 removes the token by itself.

## Testing on Android

1. Build with `VITE_PUSH=on` and `google-services.json`, then open **My turn**. On Android 13+ the app asks
   to allow notifications.
2. The "Live queue" notification shows a countdown, three segments and "#3 in line · Room 2". On Android
   16 it is promoted to a Live Update (status-bar chip and the lock screen).
3. Swipe the app away and move the line from the desk. FCM data messages keep the notification current.
   It ends when the visit finishes.

The Android code compiles (`gradlew :app:compileDebugJavaWithJavac`). The Swift code has not been built
here: it needs a Mac with Xcode.
