import { defineConfig } from 'vite';

// Entry: index.html → src/main.js. The frozen prototype is still served in dev at
// /original/boxed-in.html, for side-by-side comparison and the parity tests.
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    open: '/',
  },
  build: {
    // three.js r128 is now bundled (~550 kB minified) instead of loaded from a CDN.
    chunkSizeWarningLimit: 700,
  },
  test: {
    include: ['tests/unit/**/*.test.js'],
    passWithNoTests: true,
  },
});
