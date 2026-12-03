import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { useOfflineAssets } from './driver.js';

/**
 * Backlog bugs fixed in step 2.3 that only show in the page itself (the unit tests cover the
 * rest): saved data is never parsed as HTML, Import and Export are in the menu, and changing the
 * color count while a chain resolves leaves nothing of the old chain behind. The game only: the
 * original has these bugs.
 */
const REPLAY_09 = readFileSync(new URL('../fixtures/golden/replay-0.9.json', import.meta.url), 'utf8');
const SEED = 1000;
const click = (page, sel) => page.locator(sel).dispatchEvent('click');

/** Open the game with `saved` in localStorage, at normal speed; fail the test on any page error. */
async function open(page, saved = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, saved }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ soundEnabled: false, colorCount: 6, swapMode: 'neumann' }));
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
  }, { seed: SEED, saved });
  await page.goto('/index.html');
  await page.waitForTimeout(1000); // the load-time match check
  await page.evaluate(() => window.__boxedIn.setUserInteracted(true));
  return errors;
}

/** A legal swap that makes a match, found through the hook. */
function findMatchingMove(page) {
  return page.evaluate(() => {
    const h = window.__boxedIn;
    const cubes = h.cubes().map(({ plane, gx, gy, gz }) => ({ plane, gx, gy, gz }));
    for (const c1 of cubes) for (const c2 of cubes) {
      if (c1 !== c2 && h.canSwap(c1, c2) && h.wouldMatch(c1, c2)) return { c1, c2 };
    }
    throw new Error('no matching move');
  });
}

async function playMatchingMove(page) {
  await page.evaluate((move) => window.__boxedIn.swap(move), await findMatchingMove(page));
  await expect.poll(() => page.evaluate(() => window.__boxedIn.isProcessing())).toBe(false);
}

test('saved colors and stats are shown as text, never parsed as HTML', async ({ page }) => {
  const markup = '<img src=x onerror="window.__pwned=1">';
  const errors = await open(page, {
    boxedIn_colors: JSON.stringify({ colors: { red: `#f00"><img src=x onerror="window.__pwned=1">`, blue: 0x123456 } }),
    boxedIn_goals: JSON.stringify({ shapes: {}, stats: { boxedInBonuses: markup, lifetimeScore: 5 } }),
  });
  await click(page, '#menu-button');
  await click(page, '#settings-colors-btn');
  // A bad saved color loads as its default; a good one is kept.
  const values = await page.locator('#colors-list input').evaluateAll((els) => els.map((e) => [e.dataset.key, e.value]));
  expect(Object.fromEntries(values)).toMatchObject({ red: '#ff0000', blue: '#123456' });
  await click(page, '#colors-close');
  await click(page, '#settings-goals-btn');
  await expect(page.locator('#goals-stats .stat-item', { hasText: 'BOXED IN' }).locator('span')).toHaveText(markup);
  expect(await page.locator('#goals-overlay img, #colors-overlay img').count()).toBe(0);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('Import and Export are in the menu, with no move needed to import', async ({ page }) => {
  const errors = await open(page);
  // A fresh game has nothing to export, but can import.
  await click(page, '#menu-button');
  await expect(page.locator('#settings-replay-export')).toBeDisabled();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click(page, '#settings-replay-import')]);
  await expect(page.locator('#settings-overlay')).not.toHaveClass(/visible/);
  await chooser.setFiles({ name: 'replay-0.9.json', mimeType: 'application/json', buffer: Buffer.from(REPLAY_09) });
  const moves = JSON.parse(REPLAY_09).moves.length;
  await expect(page.locator('#replay-bar')).toHaveClass(/active/);
  await expect(page.locator('#replay-label')).toHaveText(`Move 0 / ${moves}`);
  await page.keyboard.press('Escape');
  await expect(page.locator('#replay-bar')).not.toHaveClass(/active/);

  // After a move, Export downloads the live log, without entering replay.
  await playMatchingMove(page);
  await click(page, '#menu-button');
  await expect(page.locator('#settings-replay-export')).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), click(page, '#settings-replay-export')]);
  const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(Object.keys(exported)).toEqual(['seed', 'settings', 'moves', 'snapshots', 'scores', 'rngStates', 'maxWindow']);
  expect([exported.moves.length, exported.snapshots.length]).toEqual([1, 2]);
  expect(exported.snapshots[1]).toEqual(await page.evaluate(() => window.__boxedIn.snapshotBoard()));
  await expect(page.locator('#replay-bar')).not.toHaveClass(/active/);
  expect(errors).toEqual([]);
});

test('changing the color count during a chain leaves nothing of the old chain behind', async ({ page }) => {
  const errors = await open(page);
  await playMatchingMove(page); // so a replay log is saved
  const savedLog = await page.evaluate(() => localStorage.getItem('boxedin-replay'));
  const move = await findMatchingMove(page);
  await page.evaluate((m) => window.__boxedIn.swap(m), move);
  await click(page, '#menu-button');
  await page.waitForTimeout(400); // the chain is resolving (its first round starts at 300 ms)
  expect(await page.evaluate(() => window.__boxedIn.isProcessing())).toBe(true);
  await click(page, '#toggle-colors');
  const after = await page.evaluate(() => ({ board: window.__boxedIn.snapshotBoard(), score: window.__boxedIn.score() }));
  expect(await page.evaluate(() => window.__boxedIn.isProcessing())).toBe(false);
  await page.waitForTimeout(3000); // longer than the rest of the old chain would take
  // The old chain's timers did nothing: no board change, no chain score, no move logged on the new board.
  expect(await page.evaluate(() => ({ board: window.__boxedIn.snapshotBoard(), score: window.__boxedIn.score() }))).toEqual(after);
  expect(await page.evaluate(() => localStorage.getItem('boxedin-replay'))).toBe(savedLog);
  await expect(page.locator('#blocks-counter')).not.toHaveClass(/active/);
  // The new game plays and logs normally.
  await click(page, '#menu-button');
  await playMatchingMove(page);
  const log = JSON.parse(await page.evaluate(() => localStorage.getItem('boxedin-replay')));
  expect([log.moves.length, log.snapshots.length, log.settings.colorCount]).toEqual([1, 2, 7]);
  expect(errors).toEqual([]);
});
