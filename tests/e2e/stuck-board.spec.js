import { test, expect } from '@playwright/test';
import { encodeBoard, loadFixtures } from '../fixtures/fixtures.js';
import { caseId, loadGame, playMove, prepareGame, readState, useOfflineAssets } from './driver.js';

/**
 * Stuck boards (2.15) in the page, game only: when no legal swap makes a match, the game says so
 * with a toast, cutting short any toast on screen (shown again after it), then reshuffles the
 * cubes (keeping their colors), and play goes on. A new game never starts stuck.
 *
 * The cases come from the fixtures: with 8 colors, Match 5+ and 4-neighbor swaps, the first
 * move of seed 1733140800000 leaves the board stuck, and seed 1000 deals a stuck board.
 */
const SETTINGS = { colorCount: 8, minMatchSize: 5, swapMode: 'neumann' };
const fixtureCase = (seed) => loadFixtures().find((f) => f.seed === seed).cases.find((c) => c.id === caseId(seed, SETTINGS));
const sortedColors = (encoded) => [...encoded].sort().join('');

async function open(page, seed) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await useOfflineAssets(page);
  await prepareGame(page, { seed, settings: SETTINGS });
  await loadGame(page, '/index.html');
  return errors;
}

test('a move that leaves the board stuck shows the notice, then reshuffles it', async ({ page }) => {
  const seed = 1733140800000;
  const { steps } = fixtureCase(seed);
  const errors = await open(page, seed);
  // Slow enough to see the stuck board before it moves: the move's match takes 1.9 s from its
  // discovery toast to the notice, within the 2.5 s that toast shows.
  await page.evaluate(() => window.__boxedIn.setGameSpeed(2));

  const toast = page.locator('#goal-toast');
  await expect(toast).not.toHaveClass(/visible/);
  await page.evaluate((m) => window.__boxedIn.swap(m), steps[0].move); // it matches, and the refill leaves the board stuck
  await expect(toast).toContainText('New! L-Pentomino discovered');
  await expect(toast).toContainText('No moves left! Shuffling the cubes');
  // The notice comes first: the board is still stuck, and the turn still under way.
  const stuck = await page.evaluate(() => ({
    board: window.__boxedIn.snapshotBoard(), stuck: window.__boxedIn.isStuck(), processing: window.__boxedIn.isProcessing(),
  }));
  expect([stuck.stuck, stuck.processing]).toEqual([true, true]);

  await page.waitForFunction(() => !window.__boxedIn.isProcessing(), null, { timeout: 10_000 });
  const after = await readState(page);
  expect(after).toEqual((({ move, ...s }) => s)(steps[0]));
  expect(after.board).not.toBe(encodeBoard(stuck.board));
  expect(sortedColors(after.board)).toBe(sortedColors(encodeBoard(stuck.board))); // the same cubes, moved
  expect(await page.evaluate(() => window.__boxedIn.isStuck())).toBe(false);
  await expect(toast).toContainText('New! L-Pentomino discovered', { timeout: 5000 }); // the toast it cut short

  // Play goes on as recorded.
  await page.evaluate(() => window.__boxedIn.setGameSpeed(0));
  for (const step of steps.slice(1, 6)) {
    await playMove(page, step.move);
    expect(await readState(page)).toEqual((({ move, ...s }) => s)(step));
  }
  expect(errors).toEqual([]);
});

test('a new game never starts stuck, and says nothing about the deal', async ({ page }) => {
  const seed = 1000;
  const errors = await open(page, seed);
  expect(await readState(page)).toEqual(fixtureCase(seed).initial);
  expect(await page.evaluate(() => window.__boxedIn.isStuck())).toBe(false);
  await expect(page.locator('#goal-toast')).not.toHaveClass(/visible/);
  expect(errors).toEqual([]);
});
