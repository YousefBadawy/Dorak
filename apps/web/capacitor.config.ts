import type { CapacitorConfig } from '@capacitor/cli';

// Native shell for the patient and doctor apps.
// Live reload: `npm run emulator:android` (or :ios) points the app at the Vite dev server,
// so every save shows up in the emulator instantly. A store build bundles `dist` instead.
const config: CapacitorConfig = {
  appId: 'app.dorak.clinic',
  appName: 'dorak',
  webDir: 'dist',
  backgroundColor: '#061A2E',
  android: { allowMixedContent: true },
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: '#061A2E', showSpinner: false },
  },
};

export default config;
