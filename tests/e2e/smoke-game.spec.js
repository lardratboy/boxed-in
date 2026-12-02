import { test, expect } from '@playwright/test';
import { loadGame, playMove, prepareGame, useOfflineAssets } from './driver.js';

/**
 * Boot + UI tour, run against both the refactored game and the original.
 * The tour fires every settings toggle, panel, sort, sound and replay control and fails
 * on any uncaught page error. Parity covers game logic; this covers the UI code paths
 * parity never reaches. If the tour passes on the original but fails on the game, the
 * refactor broke something.
 *
 * Buttons are triggered with dispatchEvent('click') rather than pointer clicks: the
 * goal is to run each handler, and stacked overlays would otherwise block clicks.
 */
const PAGES = { game: '/index.html', original: '/original/boxed-in.html' };
const SETUP = { seed: 1000, settings: { colorCount: 6, minMatchSize: 4, swapMode: 'moore' } };

// Two left-wall cubes in the corner row: neighbors in every swap mode.
const CORNER_SWAP = {
  c1: { plane: 'left', gx: -1, gy: 0, gz: 0 },
  c2: { plane: 'left', gx: -1, gy: 0, gz: 1 },
};

for (const [name, url] of Object.entries(PAGES)) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      await useOfflineAssets(page);
      await prepareGame(page, SETUP);
    });

    test('boots with a full board', async ({ page }) => {
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await loadGame(page, url);
      await expect(page.locator('canvas')).toBeVisible();
      await expect(page.locator('#score')).toHaveText(/^Score: [\d,]+$/);
      const board = await page.evaluate(() => window.__boxedIn.snapshotBoard());
      expect(board).toHaveLength(75);
      expect(board.every((c) => c !== null)).toBe(true);
      expect(errors).toEqual([]);
    });

    test('UI tour raises no page errors', async ({ page }) => {
      test.setTimeout(60_000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await loadGame(page, url);
      const click = (sel) => page.locator(sel).dispatchEvent('click');

      // Settings: every toggle, cycled through all values.
      await click('#menu-button');
      for (const id of ['toggle-symbols', 'toggle-sound', 'toggle-flair']) {
        await click(`#${id}`); await click(`#${id}`);
      }
      for (let i = 0; i < 3; i++) { await click('#toggle-swap-mode'); await click('#toggle-match-mode'); }
      for (let i = 0; i < 4; i++) await click('#toggle-colors');

      // Colors panel.
      await click('#settings-colors-btn');
      await expect(page.locator('#colors-list .color-item')).toHaveCount(8);
      await click('#colors-apply');
      await click('#settings-colors-btn');
      await click('#colors-reset');
      await click('#colors-close');

      // Effects panel.
      await click('#settings-effects-btn');
      for (const id of ['toggle-game-speed', 'toggle-spinning', 'toggle-particles',
        'toggle-popups', 'toggle-starfield', 'toggle-match-flash']) {
        await click(`#${id}`);
      }
      await click('#effects-reset');
      await click('#effects-close');

      // Sounds panel.
      await click('#settings-sounds-btn');
      await expect(page.locator('#sounds-list .sound-row')).toHaveCount(10);
      await page.locator('#sounds-list .sound-preview').first().dispatchEvent('click');
      await page.locator('#sounds-list .sound-toggle').first().dispatchEvent('click');
      await click('#sounds-all-off');
      await click('#sounds-all-on');
      await click('#sounds-close');

      // Collection panel, sorts, reset dialog.
      await click('#settings-goals-btn');
      await expect(page.locator('#goals-list .goal-item')).toHaveCount(17);
      for (const sort of ['date', 'name', 'count']) await click(`#goals-sort [data-sort="${sort}"]`);
      await click('#reset-btn');
      await click('#reset-cancel');
      await click('#reset-btn');
      await click('#reset-confirm-btn');
      await click('#goals-close');
      await click('#menu-button');

      // Game speed 0 was reset by the Effects reset above; restore it, then play two moves.
      await page.evaluate(() => window.__boxedIn.setGameSpeed(0));
      await playMove(page, CORNER_SWAP);
      await playMove(page, CORNER_SWAP);

      // Replay: keyboard, bar controls, export.
      await page.keyboard.press('r');
      await expect(page.locator('#replay-bar')).toHaveClass(/active/);
      for (const key of ['ArrowLeft', 'Home', 'ArrowRight', 'End']) await page.keyboard.press(key);
      await click('#replay-speed');
      await click('#replay-start');
      await click('#replay-back');
      await click('#replay-fwd');
      await click('#replay-end');
      await page.locator('#replay-slider').fill('0');
      await page.locator('#replay-slider').blur(); // the game ignores keys typed into an <input>
      const download = page.waitForEvent('download');
      await click('#replay-export');
      const replay = JSON.parse(await (await download).createReadStream().then(async (s) => {
        let text = ''; for await (const chunk of s) text += chunk; return text;
      }));
      expect(replay.snapshots.length).toBeGreaterThanOrEqual(3);
      await page.keyboard.press(' ');
      await page.keyboard.press(' ');
      await click('#replay-play-from');
      await expect(page.locator('#replay-bar')).not.toHaveClass(/active/);
      // Play From Here near the start truncates the log below the 2 snapshots replay needs.
      await playMove(page, CORNER_SWAP);
      await playMove(page, CORNER_SWAP);
      await page.keyboard.press('r');
      await expect(page.locator('#replay-bar')).toHaveClass(/active/);
      await click('#replay-exit');
      await expect(page.locator('#replay-bar')).not.toHaveClass(/active/);

      // Debug bar.
      await page.keyboard.press('d');
      await page.mouse.move(400, 400);
      await expect(page.locator('#debug-bar')).toHaveClass(/active/);
      await page.keyboard.press('d');

      await page.waitForTimeout(500); // let pending UI timers (toasts, popups) run
      expect(errors).toEqual([]);
    });
  });
}
