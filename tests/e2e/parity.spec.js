import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { loadGame, playMove, prepareGame, readProgress, readState, useOfflineAssets } from './driver.js';

/**
 * Behavior parity: replay every golden fixture (tests/fixtures/golden/seed-*.json, captured
 * from the game by scripts/capture-fixtures.js; first captured from the original in 1.1) and
 * require the same board, score, RNG state and combo level after every move, and the same
 * shape counts and stats at the end.
 *
 * PARITY_TARGET selects the page under test. It defaults to the game; set
 * PARITY_TARGET=/original/boxed-in.html to check whether the original still plays them.
 */
const TARGET = process.env.PARITY_TARGET ?? '/index.html';
const fixtures = loadFixtures();

// Each case renders WebGL in software and plays 40 moves: ~10 s alone, slower when
// workers compete for CPU. The default 30 s timeout is too tight.
test.describe.configure({ timeout: 120_000 });

for (const fixture of fixtures) {
  test.describe(`parity ${TARGET} seed ${fixture.seed}`, () => {
    for (const c of fixture.cases) {
      test(c.id, async ({ page }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await useOfflineAssets(page);
        await prepareGame(page, { seed: fixture.seed, settings: c.settings });
        await loadGame(page, TARGET);

        expect(await readState(page), 'initial board').toEqual(c.initial);
        for (const [i, step] of c.steps.entries()) {
          const { move, ...expected } = step;
          await playMove(page, move);
          expect(await readState(page), `after move ${i + 1}: ${JSON.stringify(move)}`).toEqual(expected);
        }
        expect(await readProgress(page), 'final shapes and stats').toEqual(c.progress);
        expect(errors).toEqual([]);
      });
    }
  });
}
