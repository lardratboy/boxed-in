import { defineConfig } from 'vite';

// The counter.dev analytics the prototype loads on every page view. The deploy workflow
// (.github/workflows/ci.yml) builds with ANALYTICS=1, so only the published site counts
// visits: not the dev server, tests or local builds.
const analytics = {
  name: 'analytics',
  apply: 'build',
  transformIndexHtml() {
    if (process.env.ANALYTICS !== '1') return [];
    return [{
      tag: 'script',
      attrs: { src: 'https://cdn.counter.dev/script.js', 'data-id': '7e2eb1d7-8adf-4c48-a2ce-fa85819300d1', 'data-utcoffset': '-7' },
      injectTo: 'head',
    }];
  },
};

// Entry: index.html → src/main.js. The frozen prototype is still served in dev at
// /original/boxed-in.html, for side-by-side comparison and the tests; builds leave it out.
export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the game at https://lardratboy.github.io/boxed-in/; `vite preview` serves
  // the build the same way. The dev server (and so every test) stays at /.
  base: command === 'build' || isPreview ? '/boxed-in/' : '/',
  plugins: [analytics],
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
    // The differential tests replay hundreds of boards through the original's code: about 4.6 s here
    // and up to 9.4 s on a GitHub runner, past Vitest's 5 s default.
    testTimeout: 30_000,
  },
}));
