import { defineConfig } from 'vite';

// Phase 1 / step 1.0: the only page is the frozen prototype.
// Step 1.2 adds index.html + src/ and switches the entry over.
const ENTRY = 'original/boxed-in.html';

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    open: `/${ENTRY}`,
  },
  build: {
    rollupOptions: {
      input: ENTRY,
    },
  },
  test: {
    include: ['tests/unit/**/*.test.js'],
    passWithNoTests: true,
  },
});
