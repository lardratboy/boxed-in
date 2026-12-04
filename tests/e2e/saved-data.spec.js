import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import {
  ORIGINAL_REFILL_FIX, installOriginalHook, loadGame, patchOriginal, playMove, prepareGame, useOfflineAssets,
} from './driver.js';
import { reference } from './golden.js';

/**
 * Data saved by the prototype must keep working. Play the original until it has saved
 * real settings, colors and progress, then load that saved data into both the original
 * and the refactored game and require that everything the player sees from it is the same.
 *
 * Except the Collection: since 2.4 the game shows the families its 0.9 named shapes became,
 * the awards and new stats (and since 2.7 the personal records a 0.9 save never kept). What the
 * game shows there is compared with a recording of the game (tests/fixtures/golden/saved-data.json;
 * UPDATE_GOLDEN=1 re-records it, golden.js). And the sounds added since 0.9 (2.7's New Record):
 * the game lists them after the original's, on, as a save without them loads them.
 *
 * Since 2.5 the original is served with that step's refill fix (ORIGINAL_REFILL_FIX), so it deals
 * and refills like the game: the fixture's moves play out the same, and both pages load the same board.
 * The data it saves is still in 0.9's format, written by 0.9's code.
 */
const ORIGINAL = '/original/boxed-in.html';
const GAME = '/index.html';
const SEED = 1000;
const CASE = loadFixtures().find((f) => f.seed === SEED).cases.find((c) => c.id === 's1000-c6-m3-moore');

const click = (page, sel) => page.locator(sel).dispatchEvent('click');

/** Play the original and change settings, colors, effects and sounds; return its localStorage. */
async function saveFromOriginal(page) {
  await useOfflineAssets(page);
  await patchOriginal(page, ORIGINAL_REFILL_FIX);
  await prepareGame(page, { seed: SEED, settings: CASE.settings });
  // Saved dates (each shape's firstDate) tick one second per `new Date()`: two shapes found in the
  // same millisecond would otherwise tie, and the families' discovery order (2.4) would vary by run.
  await page.addInitScript(() => {
    const Real = Date, now = Date.now;
    let t = Real.UTC(2025, 0, 1);
    // eslint-disable-next-line no-global-assign
    Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t += 1000])); } };
    Date.now = now;
  });
  await loadGame(page, ORIGINAL);
  for (const step of CASE.steps.slice(0, 20)) await playMove(page, step.move);

  await click(page, '#menu-button');
  for (const id of ['toggle-symbols', 'toggle-match-mode', 'toggle-swap-mode', 'toggle-flair']) await click(page, `#${id}`);
  await click(page, '#settings-colors-btn');
  await page.locator('#colors-list input').nth(2).evaluate((el) => {
    el.value = '#123456';
    el.dispatchEvent(new Event('change'));
  });
  await click(page, '#colors-apply');
  await click(page, '#settings-effects-btn');
  for (const id of ['toggle-particles', 'toggle-starfield', 'toggle-game-speed']) await click(page, `#${id}`);
  await click(page, '#effects-close');
  await click(page, '#settings-sounds-btn');
  await page.locator('#sounds-list .sound-toggle').nth(1).dispatchEvent('click');
  await click(page, '#sounds-close');

  return page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
}

/** Open a page with exactly `saved` in localStorage; read everything that depends on it. */
async function viewWithSavedData(browser, url, saved) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await useOfflineAssets(page);
  if (url === ORIGINAL) await patchOriginal(page, ORIGINAL_REFILL_FIX);
  await page.addInitScript(({ seed, saved }) => {
    Date.now = () => seed;
    localStorage.clear();
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
  }, { seed: SEED, saved });
  await page.goto(url);
  await installOriginalHook(page);
  await page.waitForTimeout(1000);

  const text = (sel) => page.locator(sel).innerText();
  const view = { score: await text('#score') };
  // 0.9's Effects row (toggle-flair) showed the spinning cubes choice, which the Effects panel shows
  // too (view.effects); since 2.9 the game's row only opens that panel.
  for (const id of ['toggle-symbols', 'toggle-swap-mode', 'toggle-match-mode', 'toggle-colors', 'toggle-sound']) {
    view[id] = await text(`#${id}`);
  }
  view.board = await page.evaluate(() => window.__boxedIn.snapshotBoard());
  await click(page, '#settings-goals-btn');
  // Since 2.12 the game folds the stats away until their row is opened (the original shows them).
  if (await page.locator('#goals-stats-fold').count()) await page.locator('#goals-stats-fold > summary').click();
  view.collection = {
    list: await text('#goals-list'),
    stats: await text('#goals-stats'),
    ...(await page.locator('#goals-summary').count() && {
      summary: await text('#goals-summary'),
      families: await page.evaluate(() => window.__boxedIn.families()),
    }),
  };
  await click(page, '#goals-close');
  await click(page, '#settings-colors-btn');
  view.colors = await page.locator('#colors-list input').evaluateAll((els) => els.map((e) => e.value));
  await click(page, '#colors-close');
  await click(page, '#settings-effects-btn');
  // Reduce Motion (2.11, game only) is a row 0.9 did not have, so a 0.9 save loads Auto.
  view.effects = await page.locator('#effects-list .effects-button:not(#toggle-reduce-motion)').allInnerTexts();
  view.reduceMotion = await page.locator('#toggle-reduce-motion').count() ? await text('#toggle-reduce-motion') : undefined;
  await click(page, '#effects-close');
  await click(page, '#settings-sounds-btn');
  view.sounds = await page.locator('#sounds-list .sound-row').evaluateAll((rows) => rows.map((r) =>
    `${r.querySelector('.sound-name').textContent}: ${r.querySelector('.sound-toggle').textContent}`));
  view.errors = errors;
  await context.close();
  return view;
}

test('the game loads data saved by the original exactly as the original does', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const saved = await saveFromOriginal(page);
  expect(Object.keys(saved).sort()).toEqual(['boxedIn_colors', 'boxedIn_goals', 'boxedIn_settings', 'boxedin-replay']);

  const original = await viewWithSavedData(browser, ORIGINAL, saved);
  const game = await viewWithSavedData(browser, GAME, saved);

  // The saved data really is non-default, so this compares something meaningful.
  expect(original.score).not.toBe('Score: 0');
  expect(original.colors).toContain('#123456');
  expect(original.sounds.some((s) => s.endsWith(': Off'))).toBe(true);
  expect(original.collection.list).not.toMatch(/^(\?\?\?\s*)+$/);
  expect(original.errors).toEqual([]);

  const { collection, sounds, reduceMotion, ...rest } = game;
  const { collection: originalCollection, sounds: originalSounds, reduceMotion: originalReduceMotion, ...originalRest } = original;
  expect(rest).toEqual(originalRest);
  expect(reduceMotion).toBe(originalReduceMotion ?? 'Auto (Off)');
  expect(sounds).toEqual([...originalSounds, 'New Record: On']);

  // The 0.9 named shapes became families. (With REFERENCE=original there is nothing to compare this with.)
  const expected = await reference('saved-data', collection, async () => collection);
  expect(collection).toEqual(expected);
  expect(Object.keys(collection.families).length).toBeGreaterThan(2);
  expect(originalCollection.stats).toContain('Lifetime Score');
});
