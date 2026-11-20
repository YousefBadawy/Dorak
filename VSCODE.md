# Working on dorak in VS Code (with a live phone preview)

## One-time setup (about 5 minutes)

1. Install **Node.js 22 or newer** from https://nodejs.org (the "LTS" button). Restart VS Code after.
2. Unzip `dorak-app.zip`, then in VS Code: **File → Open Folder… → dorak-app**.
3. When VS Code asks "install recommended extensions?", click **Install** (test runner + formatter).
4. Open the terminal: **View → Terminal** (or Ctrl + `), and run:
   ```bash
   npm install
   ```

## Live phone emulator while you edit

The app runs as a real native app (Capacitor) inside a phone emulator. Every time you save a
file in VS Code, the emulator updates within a second. No rebuild.

### Android Emulator (Windows or Mac)

One-time:
1. Install **Android Studio** from https://developer.android.com/studio (accept the default SDK).
2. Android Studio → **More Actions → Virtual Device Manager → Create device** → pick **Pixel 8**
   → download the suggested system image → **Finish**. Press **▶** to start it once.
3. Tell your computer where Java and the Android SDK are (then restart VS Code):
   - **Windows** (PowerShell):
     ```powershell
     setx JAVA_HOME "C:\Program Files\Android\Android Studio\jbr"
     setx ANDROID_HOME "$env:LOCALAPPDATA\Android\Sdk"
     ```
   - **Mac** (add to `~/.zshrc`):
     ```bash
     export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
     export ANDROID_HOME="$HOME/Library/Android/sdk"
     export PATH="$PATH:$ANDROID_HOME/platform-tools"
     ```

Every time:
1. Start the emulator (Android Studio → Virtual Device Manager → ▶), and put its window next to VS Code.
2. VS Code → **Terminal → Run Task… → Dorak: live app in Android Emulator**
   (or in the terminal: `npm run emulator:android`).
   The first build takes 2–5 minutes; after that it's seconds. Pick the emulator if asked.
3. The patient app opens on the phone. Edit `apps/web/src/surfaces/Patient.tsx`, save, watch it change.
   The small bar at the bottom of the phone switches to **Doctor**, **WA** (WhatsApp) or **Desk**.

### iOS Simulator (Mac only)

1. Install **Xcode** from the App Store, open it once and accept the extra components.
2. VS Code → **Run Task… → Dorak: live app in iOS Simulator** (or `npm run emulator:ios`).

### Inside VS Code instead (Ionic extension)

The recommended **Ionic** extension adds a sidebar with **Run On Android / iOS** (live reload) and
**Preview**, which shows the app in a phone frame inside VS Code and refreshes as you save.

### Your real phone

Plug in an Android phone with USB debugging on, run the same task and choose the phone instead
of the emulator. Or, without installing anything: open the `Network:` address the terminal shows
on your phone's browser (same Wi-Fi) and add `#patient`.

## Quick preview in the browser (no emulator)

1. **Start the app:** press **Ctrl + Shift + B** (Mac: **Cmd + Shift + B**).
   This runs the task "Dorak: start (API + web)": the API on port 8787 and the web app on 5173.
   Wait for `Local: http://localhost:5173/` in the terminal.
2. **Open the phone beside your code:**
   - **Ctrl + Shift + P** → type **Simple Browser: Show** → paste `http://localhost:5173/#preview`
   - Drag its tab to the right half of the window so code and phone sit side by side.
   - The buttons on top switch screens: **Patient · WhatsApp · Doctor · Desk · All phones**.
     It remembers your choice and scales the phone to fit the panel.
3. **Edit and save** any file in `apps/web/src`: the phone updates within a second, no refresh.
   Changes in `packages/core` (queue rules) update too; changes in `apps/api` restart the API.

Prefer a separate phone-sized window? Press **F5** and pick **Phone preview window (Chrome)**.

## See it on your real phone

Phone and laptop on the same Wi-Fi: the terminal shows `Network: http://192.168.x.x:5173/`.
Open that address on your phone, add `#patient` (or `#doctor`, `#whatsapp`) to the end,
and use "Add to Home Screen" so it opens like an app. Windows may ask to allow Node through
the firewall: click **Allow**.

## Handy

| You want | Do |
|---|---|
| Every screen at once | open `http://localhost:5173/` |
| Run without the API | Terminal → Run Task → **Dorak: start offline (no API)** |
| Start the evening over | **Reset evening** in the studio, or POST `/dev/reset` |
| Run the tests | Terminal → Run Task → **Dorak: run tests** (or the flask icon in the sidebar) |
| Debug the server | Run and Debug → **Debug API** |

## Where things live

| Folder | What to edit there |
|---|---|
| `apps/web/src/surfaces/Patient.tsx` | patient app screens |
| `apps/web/src/surfaces/Doctor.tsx` | doctor app |
| `apps/web/src/surfaces/Desk.tsx` | secretary desk |
| `apps/web/src/surfaces/WhatsApp.tsx` | WhatsApp simulator |
| `apps/web/src/styles.css` | colours, fonts, buttons (design tokens at the top) |
| `packages/core/src/engine.ts` | queue rules, WhatsApp assistant replies |
| `packages/core/src/seed.ts` | the demo evening (doctors, patients, bookings) |
