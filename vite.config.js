import { defineConfig } from 'vite';

// Entry: index.html → src/main.js. The frozen prototype is still served in dev at
// /original/boxed-in.html, for side-by-side comparison and the tests; builds leave it out.
export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the game at https://lardratboy.github.io/boxed-in/; `vite preview` serves
  // the build the same way. The dev server (and so every test) stays at /.
  base: command === 'build' || isPreview ? '/boxed-in/' : '/',
  server: {
    port: 5173,
    strictPort: true,
    open: '/',
  },
  build: {
    // three.js is bundled (r128 was ~550 kB minified, the current release ~620 kB) instead of loaded from a CDN.
    chunkSizeWarningLimit: 700,
  },
  test: {
    include: ['tests/unit/**/*.test.js'],
    // The differential tests replay hundreds of boards through the original's code: about 4.6 s here
    // and up to 9.4 s on a GitHub runner, past Vitest's 5 s default.
    testTimeout: 30_000,
  },
}));
