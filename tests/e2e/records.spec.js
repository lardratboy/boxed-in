import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { loadGame, playMove, useOfflineAssets } from './driver.js';

/**
 * Personal records (2.7) in the page, game only: beating a record worth celebrating shows the
 * NEW RECORD card and plays the New Record fanfare, the Collection lists the records, and Text
 * Popups off hides the card but keeps the sound.
 *
 * The moves are the fixture case s1000-c6-m4-moore's. Its moves 1 to 10 score at most 48 points
 * and move 11 scores 284 (the fixture's score after each move), so with a saved best move of 200
 * the first ten pass quietly and the eleventh beats it by 84.
 */
const SEED = 1000;
const SETTINGS = { colorCount: 6, minMatchSize: 4, swapMode: 'moore' };
const CASE = loadFixtures().find((f) => f.seed === SEED).cases.find((c) => c.id === 's1000-c6-m4-moore');
const MOVES = CASE.steps.map((s) => s.move);
/** The fanfare's last chord note: no other sound plays it. */
const FANFARE_NOTE = 1568;
/** Records chosen so that only the best move can be beaten. */
const GOALS = { shapes: {}, stats: { lifetimeScore: 0, bestMovePoints: 200, maxCombo: 99, bestMoveCubes: 999 } };

const click = (page, sel) => page.locator(sel).dispatchEvent('click');

async function open(page, settings = {}) {
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings, goals }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, howToPlaySeen: true }));
    localStorage.setItem('boxedIn_goals', JSON.stringify(goals));
    const seen = (window.__seen = { cards: [], notes: [] });
    const make = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const o = make.call(this);
      const f = o.frequency.setValueAtTime.bind(o.frequency);
      o.frequency.setValueAtTime = (v, t) => { seen.notes.push(Math.round(v)); return f(v, t); };
      return o;
    };
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains('record-flash')) seen.cards.push(n.innerText);
    }).observe(document, { childList: true, subtree: true });
  }, { seed: SEED, settings: { ...SETTINGS, soundEnabled: true, ...settings }, goals: GOALS });
  await loadGame(page, '/index.html');
  // A click on an empty spot (top left, beside the title) wakes the audio, as a player's first click does.
  await page.mouse.click(5, 5);
}

const seen = (page) => page.evaluate(() => ({ cards: [...window.__seen.cards], notes: [...window.__seen.notes] }));
const stat = (page, label) => page.locator('#goals-stats .stat-item', { hasText: label }).locator('span');

test('beating a record shows the celebration and plays the fanfare; the Collection lists the records', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);

  for (const move of MOVES.slice(0, 10)) await playMove(page, move);
  let s = await seen(page);
  expect(s.cards).toEqual([]);
  expect(s.notes.length).toBeGreaterThan(0); // sound is on, so its absence below means something
  expect(s.notes).not.toContain(FANFARE_NOTE);

  await playMove(page, MOVES[10]);
  const card = page.locator('#ui-layer .record-flash');
  await expect(card).toBeVisible();
  await expect(card.locator('.record-title')).toHaveText('🏆 NEW RECORD');
  await expect(card.locator('.record-row')).toHaveCount(1);
  await expect(card.locator('.record-row')).toHaveText(['Best move284 pts+84']);
  await expect.poll(async () => (await seen(page)).notes.filter((n) => n === FANFARE_NOTE).length).toBe(1);

  const stats = await page.evaluate(() => window.__boxedIn.progress().stats);
  expect(stats).toMatchObject({ bestMovePoints: 284, maxCombo: 99, bestMoveCubes: 999 });
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('boxedIn_goals'))).stats.bestMovePoints).toBe(284);

  await click(page, '#menu-button');
  await click(page, '#settings-goals-btn');
  await expect(stat(page, 'Best Move')).toHaveText('284 pts');
  await expect(stat(page, 'Best Combo')).toHaveText('99×');
  await expect(stat(page, 'Most Cubes in a Move')).toHaveText('999');

  // The card leaves by itself.
  await expect(card).toHaveCount(0, { timeout: 5000 });
  expect(errors).toEqual([]);
});

test('with Text Popups off the card stays hidden, but the fanfare still plays', async ({ page }) => {
  await open(page, { flairTextPopups: false });
  for (const move of MOVES.slice(0, 11)) await playMove(page, move);
  await expect.poll(async () => (await seen(page)).notes.filter((n) => n === FANFARE_NOTE).length).toBe(1);
  expect((await seen(page)).cards).toEqual([]);
  expect((await page.evaluate(() => window.__boxedIn.progress().stats)).bestMovePoints).toBe(284);
});

test('records a 0.9 save never kept show as a dash until a move sets them, quietly', async ({ page }) => {
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false, howToPlaySeen: true }));
    localStorage.setItem('boxedIn_goals', JSON.stringify({ shapes: {}, stats: { totalCubesCleared: 400, totalMatches: 80, maxCombo: 5, boxedInBonuses: 0, lifetimeScore: 7000 } }));
  }, { seed: SEED, settings: SETTINGS });
  await loadGame(page, '/index.html');
  await click(page, '#menu-button');
  await click(page, '#settings-goals-btn');
  await expect(stat(page, 'Best Move')).toHaveText('—');
  await expect(stat(page, 'Most Cubes in a Move')).toHaveText('—');
  await expect(stat(page, 'Best Combo')).toHaveText('5×');
  await click(page, '#goals-close');

  for (const move of MOVES.slice(0, 3)) await playMove(page, move); // 0, 4 and 48 points
  await expect(page.locator('.record-flash')).toHaveCount(0);
  expect((await page.evaluate(() => window.__boxedIn.progress().stats))).toMatchObject({ bestMovePoints: 48, maxCombo: 5 });
});
