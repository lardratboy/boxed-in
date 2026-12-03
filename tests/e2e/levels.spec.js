import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { REWARDS } from '../../src/core/rewards.js';
import { levelFor } from '../../src/core/levels.js';
import { loadGame, playMove, useOfflineAssets } from './driver.js';

/**
 * Levels (2.8) in the page, game only: a 0.9 save starts at the level its score has earned, a
 * move that crosses a threshold raises the level on the HUD with a toast naming what it unlocks,
 * the Level & Rewards panel applies unlocked rewards (and refuses locked ones), choices survive a
 * reload, and Reset Progress locks them again.
 *
 * The moves are the fixture case s1000-c6-m4-moore's: its first ten moves score 184 points in all
 * and the eleventh 284, so from 13,300 points (level 9) the eleventh crosses 13,500 (level 10).
 */
const SEED = 1000;
const SETTINGS = { colorCount: 6, minMatchSize: 4, swapMode: 'moore' };
const MOVES = loadFixtures().find((f) => f.seed === SEED).cases.find((c) => c.id === 's1000-c6-m4-moore').steps.map((s) => s.move);
const STATS_09 = { totalCubesCleared: 900, totalMatches: 150, maxCombo: 5, boxedInBonuses: 1, lifetimeScore: 13300 };

const click = (page, sel) => page.locator(sel).dispatchEvent('click');
const stats = (page) => page.evaluate(() => window.__boxedIn.progress().stats);
const look = (page) => page.evaluate(() => window.__boxedIn.look());
const choice = (page, kind, id) => page.locator(`.reward-choice[data-kind="${kind}"][data-id="${id}"]`);

/** Open the game with `saved` in localStorage on the first load only (a reload keeps what the game saved). */
async function open(page, { goals = { shapes: {}, stats: STATS_09 }, settings = {} } = {}) {
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings, goals }) => {
    Date.now = () => seed;
    window.__toasts = [];
    new MutationObserver(() => {
      const t = document.querySelector('#goal-toast .toast-text')?.textContent;
      if (t && window.__toasts.at(-1) !== t) window.__toasts.push(t);
    }).observe(document, { childList: true, subtree: true, characterData: true });
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false, howToPlaySeen: true }));
    localStorage.setItem('boxedIn_goals', JSON.stringify(goals));
  }, { seed: SEED, settings: { ...SETTINGS, ...settings }, goals });
  await loadGame(page, '/index.html');
}

async function openRewards(page) {
  await click(page, '#menu-button');
  await click(page, '#settings-rewards-btn');
  await expect(page.locator('#rewards-overlay')).toHaveClass(/visible/);
}

test('a 0.9 save starts at its level, and a move across a threshold raises it with a toast', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  expect(levelFor(13300)).toBe(9);
  await expect(page.locator('#level-label')).toHaveText('LEVEL 9');
  expect((await stats(page)).level).toBe(9);

  for (const move of MOVES.slice(0, 10)) await playMove(page, move);
  await expect(page.locator('#level-label')).toHaveText('LEVEL 9');
  const width = await page.locator('#level-fill').evaluate((e) => parseFloat(e.style.width));
  expect(width).toBeGreaterThan(90); // 13,484 of 10,800..13,500

  await playMove(page, MOVES[10]);
  await expect(page.locator('#level-label')).toHaveText('LEVEL 10');
  await expect(page.locator('#level-display')).toHaveClass(/level-up/);
  // It goes ahead of the shape toasts waiting: it shows within one toast's time (2.8 s), where
  // behind two waiting toasts it would take 5.6 s or more, and shape toasts still follow it.
  const LEVEL_TOAST = 'Level 10! Unlocked: Glossy cubes';
  await expect.poll(() => page.evaluate(() => window.__toasts), { timeout: 4000 }).toContain(LEVEL_TOAST);
  await expect.poll(async () => {
    const t = await page.evaluate(() => window.__toasts);
    return t.length - 1 - t.indexOf(LEVEL_TOAST);
  }, { timeout: 10_000 }).toBeGreaterThan(0);
  const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('boxedIn_goals'))).stats;
  expect(saved).toMatchObject({ level: 10, lifetimeScore: 13768 });
  expect(errors).toEqual([]);
});

test('the Level & Rewards panel applies unlocked rewards, refuses locked ones, and keeps them over a reload', async ({ page }) => {
  await open(page);
  const classic = await look(page);
  expect(classic).toMatchObject({ material: 'MeshPhongMaterial', shininess: 100, transparent: false });

  await openRewards(page);
  await expect(page.locator('.rewards-level-title')).toHaveText('Level 9');
  await expect(page.locator('.reward-choice')).toHaveCount(REWARDS.length);
  await expect(page.locator('.reward-choice.locked')).toHaveCount(REWARDS.filter((r) => r.level > 9).length);
  await expect(choice(page, 'cubes', 'glossy')).toBeDisabled();
  await expect(choice(page, 'cubes', 'glossy')).toContainText('Level 10');
  for (const kind of ['palette', 'cubes', 'stars']) await expect(choice(page, kind, 'classic')).toHaveClass(/active/);

  await choice(page, 'palette', 'neon').click();
  await choice(page, 'cubes', 'matte').click();
  await choice(page, 'stars', 'aurora').click();
  await choice(page, 'cubes', 'glossy').click({ force: true }); // locked: nothing happens
  for (const [kind, id] of [['palette', 'neon'], ['cubes', 'matte'], ['stars', 'aurora']]) await expect(choice(page, kind, id)).toHaveClass(/active/);
  await expect(choice(page, 'palette', 'classic')).not.toHaveClass(/active/);

  const styled = await look(page);
  expect(styled).toMatchObject({ material: 'MeshLambertMaterial', tints: REWARDS.find((r) => r.id === 'aurora').stars });
  expect(classic.tints).toEqual(REWARDS.find((r) => r.kind === 'stars' && r.id === 'classic').stars);
  expect(styled.stars).not.toEqual(classic.stars);
  const saved = await page.evaluate(() => ({
    settings: JSON.parse(localStorage.getItem('boxedIn_settings')), colors: JSON.parse(localStorage.getItem('boxedIn_colors')).colors,
  }));
  expect(saved.settings).toMatchObject({ cubeStyle: 'matte', starfieldStyle: 'aurora' });
  expect(saved.colors).toEqual(REWARDS.find((r) => r.id === 'neon').colors);

  // A click outside the panel closes it without selecting the cube under it.
  await page.mouse.click(5, 400);
  await expect(page.locator('#rewards-overlay')).not.toHaveClass(/visible/);
  expect(await page.evaluate(() => window.__boxedIn.selected())).toBeNull();

  // Star positions and shades are random each load: the tints and the material are what must stay.
  await page.reload();
  await page.waitForTimeout(1000);
  const { stars, ...kept } = await look(page);
  expect(kept).toEqual((({ stars: _, ...rest }) => rest)(styled));
});

test('Reset Progress locks the rewards again: the look goes back to Classic, the colors stay', async ({ page }) => {
  await open(page, { settings: { cubeStyle: 'glossy', starfieldStyle: 'nebula' }, goals: { shapes: {}, stats: { lifetimeScore: 20000 } } });
  await expect(page.locator('#level-label')).toHaveText('LEVEL 12');
  expect(await look(page)).toMatchObject({ material: 'MeshPhongMaterial', shininess: 300 });
  const nebulaStars = (await look(page)).stars;

  await click(page, '#menu-button');
  await click(page, '#settings-goals-btn');
  await click(page, '#reset-btn');
  await click(page, '#reset-confirm-btn');
  await expect(page.locator('#level-label')).toHaveText('LEVEL 1');
  const after = await look(page);
  expect(after).toMatchObject({ material: 'MeshPhongMaterial', shininess: 100 });
  expect(after.stars).not.toEqual(nebulaStars);
  expect(after.tints).toEqual(REWARDS.find((r) => r.kind === 'stars' && r.id === 'classic').stars);
  expect((await stats(page)).level).toBe(1);
  // The choice is kept, for when the level comes back.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('boxedIn_settings')).cubeStyle)).toBe('glossy');

  await click(page, '#goals-close');
  await click(page, '#settings-rewards-btn');
  await expect(choice(page, 'cubes', 'classic')).toHaveClass(/active/);
  await expect(choice(page, 'cubes', 'glossy')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#rewards-overlay')).not.toHaveClass(/visible/);
});
