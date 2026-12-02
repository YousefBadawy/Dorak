import type { CapacitorConfig } from '@capacitor/cli';

// Native shell for the patient, secretary and doctor apps.
// Store builds: `npm run mobile:sync` bundles `dist` built with --mode native (talks to VITE_API_URL).
// Live reload: `npm run emulator:android` (or :ios) points the app at the Vite dev server.
const config: CapacitorConfig = {
  appId: 'app.dorak.clinic',
  appName: 'Dorak',
  webDir: 'dist',
  backgroundColor: '#ffffff',
  // The app only talks to the API over https; live reload sets its own exception.
  android: { allowMixedContent: false },
  plugins: {
    // plain white with "Dr."; the app hides it as soon as its own "Dr." → "Dorak" animation starts (3 s at most)
    SplashScreen: { launchShowDuration: 3000, launchAutoHide: true, launchFadeOutDuration: 0, backgroundColor: '#ffffff', showSpinner: false },
    // Android 15+ draws edge to edge: Capacitor passes the system-bar insets to CSS as
    // --safe-area-inset-* (styles.css turns them into --sat/--sab/--sal/--sar).
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
    // medicine reminders on Android: the white plus in the status bar, tinted blue
    LocalNotifications: { smallIcon: 'ic_stat_dorak', iconColor: '#0A84FF' },
  },
};

export default config;
