import type { CapacitorConfig } from '@capacitor/cli';

// Native shell for the patient, secretary and doctor apps.
// Store builds: `npm run mobile:sync` bundles `dist` built with --mode native (talks to VITE_API_URL).
// Live reload: `npm run emulator:android` (or :ios) points the app at the Vite dev server.
const config: CapacitorConfig = {
  appId: 'app.dorak.clinic',
  appName: 'Dorak',
  webDir: 'dist',
  backgroundColor: '#061A2E',
  // The app only talks to the API over https; live reload sets its own exception.
  android: { allowMixedContent: false },
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: '#061A2E', showSpinner: false },
    // Android 15+ draws edge to edge: Capacitor passes the system-bar insets to CSS as
    // --safe-area-inset-* (styles.css turns them into --sat/--sab/--sal/--sar).
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
