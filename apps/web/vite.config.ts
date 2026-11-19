import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode demo` makes one self-contained HTML file that runs the whole clinic
// in the browser (no server); the normal build talks to the API.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  server: {
    port: 5173,
    host: true, // also reachable from a phone on the same Wi-Fi
    proxy: { '/api': 'http://localhost:8787', '/dev': 'http://localhost:8787', '/socket.io': { target: 'ws://localhost:8787', ws: true } },
  },
}));
