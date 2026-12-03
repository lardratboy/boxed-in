import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { canonicalSignature } from '../../src/core/polyomino.js';
import { COLLECTION } from '../../src/config.js';
import { polyominoes } from '../unit/polyominoes.js';
import { loadGame, playMove, useOfflineAssets } from './driver.js';

/**
 * The shape-family Collection (2.4) in the page, game only: a big collection renders a page
 * of cards at a time, the controls pick what is shown, a 0.9 save becomes families, finds
 * survive closing the page at once, and the reset dialog clears them.
 */
const SEED = 1000;
const SETTINGS = { colorCount: 6, minMatchSize: 4, swapMode: 'moore' };
const MOVES = loadFixtures().find((f) => f.seed === SEED).cases.find((c) => c.id === 's1000-c6-m4-moore').steps.map((s) => s.move);
const click = (page, sel) => page.locator(sel).dispatchEvent('click');
const cards = (page) => page.locator('#goals-list .family-card');

/** Every free polyomino of 3 to 8 cells, as a saved collection: 531 families. */
const BIG = (() => {
  const sigs = [...new Set(polyominoes(8).filter((p) => p.length >= 3).map(canonicalSignature))];
  return Object.fromEntries(sigs.map((sig, d) => [sig, { n: 1 + (d % 7), b: (1 << (d % 6)) | (1 << 8) | (1 << 18), d }]));
})();

async function open(page, saved = {}) {
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings, saved }) => {
    Date.now = () => seed;
    if (sessionStorage.getItem('seeded')) return; // a reload keeps what the game saved
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false, howToPlaySeen: true }));
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
  }, { seed: SEED, settings: SETTINGS, saved });
  await loadGame(page, '/index.html');
}

test('a big collection renders a page of cards at a time, and the rest as the list scrolls', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, { boxedIn_families: JSON.stringify(BIG) });
  const total = Object.keys(BIG).length;
  expect(total).toBe(531);

  await click(page, '#menu-button');
  await click(page, '#settings-goals-btn');
  await expect(cards(page)).toHaveCount(COLLECTION.pageSize);
  await expect(page.locator('#goals-summary')).toHaveText(/^531 shapes · /);
  for (let i = 0; i < 20 && (await cards(page).count()) < total; i++) {
    await page.locator('#goals-list').evaluate((l) => { l.scrollTop = l.scrollHeight; });
    await page.waitForTimeout(100);
  }
  await expect(cards(page)).toHaveCount(total);
  await expect(page.locator('#goals-list .family-more')).toHaveCount(0);

  // Size filter: the 35 free hexominoes; then the newest first.
  await page.locator('#goals-size').selectOption('6');
  await expect(cards(page)).toHaveCount(35);
  await expect(cards(page).first().locator('.family-name')).toHaveText('6-cube shape');
  await page.locator('#goals-size').selectOption('all');
  await click(page, '#goals-sort [data-sort="newest"]');
  const newest = Object.entries(BIG).sort(([, a], [, b]) => b.d - a.d)[0];
  await expect(cards(page).first().locator('.family-count')).toHaveText(`×${newest[1].n}`);
  await page.locator('#goals-size').selectOption('corner');
  await expect(page.locator('#goals-list .goals-empty')).toHaveText('No shapes of this size yet.');

  // Nothing found yet this session.
  await click(page, '#goals-scope [data-scope="session"]');
  await expect(page.locator('#goals-list .goals-empty')).toHaveText('Nothing collected this session yet.');
  expect(errors).toEqual([]);
});

test('a 0.9 save: its named shapes become families, and an L and a J are one', async ({ page }) => {
  const shape = (count, day) => ({ count, firstDate: day ? `2025-01-0${day}T00:00:00.000Z` : null });
  const goals = {
    shapes: { 'line-3': shape(12, 1), 'l-shape': shape(2, 3), 'j-shape': shape(3, 2), 'bridge': shape(4, 1), 'blob': shape(1, 4) },
    stats: { totalCubesCleared: 50, totalMatches: 14, maxCombo: 3, boxedInBonuses: 0, lifetimeScore: 900 },
  };
  await open(page, { boxedIn_goals: JSON.stringify(goals) });
  await click(page, '#menu-button');
  await click(page, '#settings-goals-btn');
  await expect(cards(page).locator('.family-name')).toHaveText(['Line (3)', 'L-Shape']);
  await expect(cards(page).locator('.family-count')).toHaveText(['×12', '×5']);
  await expect(page.locator('#goals-stats .stat-item', { hasText: 'Bridges' }).locator('span')).toHaveText('4');
});

test('finds are saved when the page closes at once, and the reset dialog clears them', async ({ page }) => {
  await open(page);
  const families = () => page.evaluate(() => window.__boxedIn.families());
  const saved = async () => JSON.parse(await page.evaluate(() => localStorage.getItem('boxedIn_families')));
  for (const move of MOVES.slice(0, 5)) await playMove(page, move);
  await page.waitForTimeout(COLLECTION.saveDelayMs + 300);
  expect(await saved()).toEqual(await families()); // the delayed save ran

  // One more find, then close the page well inside the save delay: only pagehide saves it.
  const before = await families();
  for (const move of MOVES.slice(5)) {
    await playMove(page, move);
    if (JSON.stringify(await families()) !== JSON.stringify(before)) break;
  }
  const found = await families();
  expect(found).not.toEqual(before);
  expect(await saved()).toEqual(before);
  await page.reload();
  await page.waitForFunction(() => window.__boxedIn);
  expect(await saved()).toEqual(found);
  expect(await families()).toEqual(found);

  await click(page, '#menu-button');
  await click(page, '#settings-goals-btn');
  await expect(cards(page)).toHaveCount(Object.keys(found).length);
  await click(page, '#reset-btn');
  await click(page, '#reset-confirm-btn');
  await expect(page.locator('#goals-list .goals-empty')).toHaveText('No shapes yet. Make a match!');
  expect(await page.evaluate(() => localStorage.getItem('boxedIn_families'))).toBe('{}');
});
