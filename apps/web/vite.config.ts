import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Modes:
//   (default)  `vite` / `vite build`        the real app; talks to the API (same origin or VITE_API_URL)
//   native     `vite build --mode native`   the store build for the Android/iOS shells; needs VITE_API_URL
//   offline    `vite --mode offline`        the whole clinic runs in the browser (dev tool)
//   demo       `vite build --mode demo`     one self-contained HTML file of the offline demo
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (mode === 'native') {
    if (!/^https:\/\//.test(env.VITE_API_URL ?? '')) {
      throw new Error('Native builds need VITE_API_URL=https://… in apps/web/.env.native (see .env.native.example).');
    }
    if (env.VITE_BACKEND === 'local') throw new Error('Native store builds must not use the offline demo (VITE_BACKEND=local).');
  }
  return {
    plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
    define: { __DEMO__: JSON.stringify(mode === 'demo') },
    build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
    // maplibre loads its worker with new URL(…, import.meta.url); pre-bundling breaks that path in dev
    optimizeDeps: { exclude: ['maplibre-gl'] },
    server: {
      port: 5173,
      host: true, // also reachable from a phone on the same Wi-Fi
      allowedHosts: ['.trycloudflare.com'], // temporary `cloudflared tunnel --url` links for testing on a phone
      proxy: { '/api': 'http://localhost:8787', '/dev': 'http://localhost:8787', '/socket.io': { target: 'ws://localhost:8787', ws: true } },
    },
  };
});
