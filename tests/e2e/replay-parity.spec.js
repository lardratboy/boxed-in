import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { loadGame, playMove, prepareGame, useOfflineAssets } from './driver.js';

/**
 * Replay parity, in the browser with real clicks and real files:
 *  - after the same 30 moves, both pages export byte-identical replay files with the same file
 *    name (the bar, and so Export and Import, only shows in replay mode);
 *  - a replay exported by the original imports into the refactor, and driving the replay bar
 *    over it (step, jump, slider, speed, auto-play, Play from here, then live moves from the
 *    fork) shows the same bar, score, board and saved log as the original at every step;
 *  - the log forked from the import exports identically too.
 */
test.describe.configure({ timeout: 240_000 });

const fixture = loadFixtures().find((f) => f.seed === 1000);
const CASE = fixture.cases.find((c) => c.id === 's1000-c6-m3-neumann');
const LIVE_MOVES = 30; // more than the 25-move window, so the log has been trimmed

function collect() {
  const $ = (id) => document.getElementById(id);
  const slider = $('replay-slider');
  const h = window.__boxedIn;
  return {
    bar: $('replay-bar').className, label: $('replay-label').textContent,
    slider: [slider.min, slider.max, slider.value],
    auto: $('replay-auto').textContent, speed: $('replay-speed').textContent,
    indicator: [$('replay-move-indicator').textContent, $('replay-move-indicator').className],
    score: $('score').textContent,
    game: { board: h.snapshotBoard().join(','), score: h.score(), rng: h.rngState() },
    saved: localStorage.getItem('boxedin-replay'),
  };
}

/** Click and return the downloaded file's name and text. */
async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
}

async function session(browser, url, importText) {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await useOfflineAssets(page);
  await prepareGame(page, { seed: fixture.seed, settings: CASE.settings });
  await loadGame(page, url);

  const steps = [];
  const snap = async (label, wait = 300) => {
    await page.waitForTimeout(wait);
    // The score counts up frame by frame; under load the last frame can come late, so also wait
    // until its text has held still for 500 ms.
    await page.waitForFunction(() => {
      const text = document.getElementById('score').textContent, now = performance.now();
      const w = (window.__scoreWatch ??= { text, since: now });
      if (w.text !== text) Object.assign(w, { text, since: now });
      return now - w.since >= 500;
    }, null, { polling: 50, timeout: 15_000 });
    steps.push([label, await page.evaluate(collect)]);
  };
  const click = async (sel, label = sel, wait) => { await page.click(sel); await snap(label, wait); };

  for (const { move } of CASE.steps.slice(0, LIVE_MOVES)) await playMove(page, move);
  await snap('after live moves', 1800); // the score counts up for 1.5 s
  await page.keyboard.press('r');
  await snap('replay mode');
  const replayExport = await download(page, '#replay-export');

  let forkExport = null;
  if (importText) { // imported while replaying the live log, which the import leaves first
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#replay-import')]);
    await chooser.setFiles({ name: 'original-replay.json', mimeType: 'application/json', buffer: Buffer.from(importText) });
    await snap('imported');
    for (let i = 0; i < 3; i++) await click('#replay-fwd', `step forward ${i + 1}`, 2100); // the move, then the count-up
    await click('#replay-back', 'step back');
    await click('#replay-end', 'to end');
    await click('#replay-start', 'to start');
    await page.locator('#replay-slider').fill('10');
    await snap('slider to 10');
    for (let i = 0; i < 3; i++) await click('#replay-speed', `speed ${i + 1}`); // 2×, 4×, 8×
    await page.click('#replay-auto');
    await page.waitForFunction(() => document.getElementById('replay-auto').textContent === '⏩', null, { timeout: 60_000 });
    await snap('auto-play ran to the end', 1800);
    await page.locator('#replay-slider').fill('20');
    await snap('slider to 20');
    await click('#replay-play-from', 'play from here');
    // Play on from the fork with the file's own next moves.
    const data = JSON.parse(importText);
    for (const move of data.moves.slice(20, 23)) await playMove(page, move);
    await snap('live moves after the fork', 1800);
    await page.keyboard.press('r');
    await snap('replay mode on the forked log');
    forkExport = await download(page, '#replay-export');
  }
  await context.close();
  return { steps, replayExport, forkExport, errors };
}

test('replays export identically, and a replay exported by the original imports and plays back the same', async ({ browser }) => {
  const original = await session(browser, '/original/boxed-in.html', null);
  const file = original.replayExport.text;
  const withImport = await session(browser, '/original/boxed-in.html', file);
  const ours = await session(browser, '/index.html', file);

  // Exports: the same bytes and file name.
  expect(ours.replayExport).toEqual(original.replayExport);
  expect(ours.forkExport).toEqual(withImport.forkExport);

  // Every step of the import tour.
  expect(ours.steps.map(([l]) => l)).toEqual(withImport.steps.map(([l]) => l));
  for (const [i, [label, expected]] of withImport.steps.entries()) expect(ours.steps[i][1], label).toEqual(expected);
  expect([...original.errors, ...withImport.errors, ...ours.errors]).toEqual([]);

  // The file really is a trimmed 25-move replay, and the tour really played it.
  const data = JSON.parse(file);
  expect(Object.keys(data)).toEqual(['seed', 'settings', 'moves', 'snapshots', 'scores', 'rngStates', 'maxWindow']);
  expect(data.moves).toHaveLength(25);
  const at = (label) => ours.steps.find(([l]) => l === label)[1];
  expect(at('imported').label).toBe('Move 0 / 25');
  expect(at('auto-play ran to the end').label).toBe('Move 25 / 25');
  expect(at('auto-play ran to the end').game.board).toBe(data.snapshots[25].join(','));
  expect(at('play from here').bar).not.toContain('active');
  expect(JSON.parse(ours.forkExport.text).moves).toEqual([...data.moves.slice(0, 23)]);
});
