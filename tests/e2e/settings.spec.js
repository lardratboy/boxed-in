import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { loadGame, playMove, useOfflineAssets } from './driver.js';

/**
 * The Settings cleanup (2.9) in the page, game only:
 * - the Effects row only opens the Effects panel (0.9's toggle there switched spinning cubes alone);
 * - flairEnabled, saved by 0.9 and never used, is dropped from a save the next time settings are saved;
 * - changing the color count deals a new board and keeps the lifetime score, level and records.
 */
const SEED = 1000;
const SETTINGS = { colorCount: 6, minMatchSize: 4, swapMode: 'moore' };
const MOVES = loadFixtures().find((f) => f.seed === SEED).cases.find((c) => c.id === 's1000-c6-m4-moore').steps.map((s) => s.move);
const STATS_09 = { totalCubesCleared: 900, totalMatches: 150, maxCombo: 5, boxedInBonuses: 1, lifetimeScore: 13300 };

const click = (page, sel) => page.locator(sel).dispatchEvent('click');
const savedSettings = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('boxedIn_settings')));

/** Open the game with `settings` (over the fixture's rules) and a 0.9 progress save in localStorage. */
async function open(page, settings = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings, goals }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify(settings));
    localStorage.setItem('boxedIn_goals', JSON.stringify(goals));
  }, { seed: SEED, settings: { ...SETTINGS, soundEnabled: false, howToPlaySeen: true, ...settings }, goals: { shapes: {}, stats: STATS_09 } });
  await loadGame(page, '/index.html');
  return errors;
}

test('the Effects row opens the Effects panel and changes no setting', async ({ page }) => {
  const errors = await open(page);
  const before = await savedSettings(page);
  await click(page, '#menu-button');

  const row = page.locator('.settings-row', { has: page.locator('.settings-label', { hasText: 'Effects' }) });
  await expect(row.locator('button')).toHaveCount(1);
  await expect(row.locator('button')).toHaveId('settings-effects-btn');
  await expect(page.locator('#toggle-flair')).toHaveCount(0);

  await click(page, '#settings-effects-btn');
  await expect(page.locator('#effects-overlay')).toHaveClass(/visible/);
  await expect(page.locator('#toggle-spinning')).toHaveText('Off');
  expect(await savedSettings(page)).toEqual(before);

  // Spinning cubes is still chosen in the panel.
  await click(page, '#toggle-spinning');
  await expect(page.locator('#toggle-spinning')).toHaveText('On');
  expect(await savedSettings(page)).toMatchObject({ ...before, flairSpinningCubes: true });
  expect(errors).toEqual([]);
});

test('a 0.9 save loses flairEnabled at its next save and keeps everything else', async ({ page }) => {
  const errors = await open(page, { flairEnabled: true, flairSpinningCubes: true, flairStarfield: false });
  expect(await savedSettings(page)).toHaveProperty('flairEnabled', true); // loading alone writes nothing

  await click(page, '#menu-button');
  await click(page, '#settings-effects-btn');
  await expect(page.locator('#toggle-spinning')).toHaveText('On');
  await expect(page.locator('#toggle-starfield')).toHaveText('Off');
  await click(page, '#toggle-particles');

  const saved = await savedSettings(page);
  expect(saved).not.toHaveProperty('flairEnabled');
  expect(saved).toMatchObject({ ...SETTINGS, flairSpinningCubes: true, flairStarfield: false, flairParticleDensity: 'high' });
  expect(errors).toEqual([]);
});

test('changing the color count deals a new board and keeps the lifetime score, level and records', async ({ page }) => {
  const errors = await open(page);
  for (const move of MOVES.slice(0, 6)) await playMove(page, move);
  const { stats } = await page.evaluate(() => window.__boxedIn.progress());
  // The HUD counts up to the new score; wait until it shows it.
  const score = `Score: ${stats.lifetimeScore.toLocaleString('en-US')}`;
  await expect(page.locator('#score')).toHaveText(score);
  const level = await page.locator('#level-label').innerText();
  const board = await page.evaluate(() => window.__boxedIn.snapshotBoard());
  expect(stats.lifetimeScore).toBeGreaterThan(STATS_09.lifetimeScore);
  expect(stats.bestMovePoints).toBeGreaterThan(0);

  await click(page, '#menu-button');
  await click(page, '#toggle-colors');
  await expect(page.locator('#toggle-colors')).toHaveText('7 Colors');

  expect(await page.evaluate(() => window.__boxedIn.snapshotBoard())).not.toEqual(board);
  await expect(page.locator('#score')).toHaveText(score);
  // The game's own score too: the next move adds to it and saves it as the lifetime score.
  expect(await page.evaluate(() => window.__boxedIn.score())).toBe(stats.lifetimeScore);
  await expect(page.locator('#level-label')).toHaveText(level);
  expect((await page.evaluate(() => window.__boxedIn.progress())).stats).toEqual(stats);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('boxedIn_goals'))).stats).toEqual(stats);
  expect(errors).toEqual([]);
});
