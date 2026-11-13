import { defineConfig } from 'vite';

// base: './' is load-bearing: the bundle must run unmodified under /g/hedgehop/ on the
// site as well as at the root in dev (design §12).
export default defineConfig({
  base: './',
  server: { port: 5191, host: true },
  preview: { port: 4691 },
  build: {
    target: 'es2020',
    // three.js alone is ~500 kB minified; the design's 1.5 MB / 250 kB gzip is the gate.
    chunkSizeWarningLimit: 1500,
  },
});
