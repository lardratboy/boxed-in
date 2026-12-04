import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { canonicalSignature } from '../../src/core/polyomino.js';
import { polyominoes } from '../unit/polyominoes.js';
import { loadGame, playMove, readState, useOfflineAssets } from './driver.js';

/**
 * Tablet polish (2.12), game only, on emulated tablets (a touch screen, so a coarse pointer) in
 * portrait and landscape, and a phone as the secondary target: every control a finger can reach is
 * at least 44 × 44 px (a mouse keeps 0.9's sizes), Settings fits the screen, the board plays by touch
 * alone (across the edges where walls meet, and after turning the tablet), a drag selects nothing,
 * the Collection scrolls by touch and folds its stats away, the NEW RECORD card stays off the board,
 * the replay bar wraps with what sits above it moved up, and the controls line speaks of taps.
 */
const SEED = 1000;
const SETTINGS = { colorCount: 6, minMatchSize: 4, swapMode: 'moore' };
const CASE = loadFixtures().find((f) => f.seed === SEED).cases.find((c) => c.id === 's1000-c6-m4-moore');
const MOVES = CASE.steps.map((s) => s.move);
/** Records chosen so that only the best move can be beaten, by the case's move 11 (records.spec.js). */
const RECORD_GOALS = { shapes: {}, stats: { lifetimeScore: 0, bestMovePoints: 200, maxCombo: 99, bestMoveCubes: 999 } };
/** Every free polyomino of 3 to 8 cells, as a saved collection: 531 families (collection.spec.js). */
const BIG = (() => {
  const sigs = [...new Set(polyominoes(8).filter((p) => p.length >= 3).map(canonicalSignature))];
  return Object.fromEntries(sigs.map((sig, d) => [sig, { n: 1 + (d % 7), b: (1 << (d % 6)) | (1 << 8) | (1 << 18), d }]));
})();

/**
 * The page's room in Safari on each tablet: the screen less about 70 px of status and address bars.
 * (In landscape on the iPad mini, one column of Settings needs 626 px and would scroll.)
 */
const TABLETS = {
  'iPad mini, portrait': { width: 768, height: 954 },
  'iPad mini, landscape': { width: 1024, height: 694 },
  'iPad Pro 11, portrait': { width: 834, height: 1124 },
  'iPad Pro 11, landscape': { width: 1194, height: 764 },
};
const PHONE = { width: 390, height: 844 };
/** The smallest touch target, in CSS px (Apple's 44 pt; Google's 48 dp is 44 to 48 px on these screens). */
const TARGET = 44;

const click = (page, sel) => page.locator(sel).dispatchEvent('click');
const at = (page, ref) => page.evaluate((r) => window.__boxedIn.cubeScreenPos(r), ref);
const selected = (page) => page.evaluate(() => window.__boxedIn.selected());

/** Load the game seeded, with these saves, at game speed 0 (driver.js). */
async function open(page, saved = {}) {
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings, saved }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false, howToPlaySeen: true }));
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, JSON.stringify(v));
  }, { seed: SEED, settings: SETTINGS, saved });
  await loadGame(page, '/index.html');
}

/** Wait for a panel's overlay to finish fading in (or out). */
const settle = (page) => page.waitForTimeout(400);

/**
 * The controls a tap can reach right now (the control itself is what is under its center) that are
 * smaller than a finger, as "name w×h".
 */
function smallTargets(page) {
  return page.evaluate((min) => {
    const out = [];
    for (const e of document.querySelectorAll('button, select, input, summary')) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(e === hit || e.contains(hit))) continue;
      if (r.width < min || r.height < min) {
        out.push(`${e.id || e.className || e.tagName} "${e.textContent.trim().slice(0, 12)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    return out;
  }, TARGET);
}

/** Open each panel in turn (and the replay bar) and collect what is too small in each. */
async function smallTargetsEverywhere(page) {
  const found = {};
  const look = async (name) => { const s = await smallTargets(page); if (s.length) found[name] = s; };
  await look('board');
  await click(page, '#menu-button'); await settle(page);
  await look('settings');
  for (const [button, name, close] of [
    ['#settings-goals-btn', 'collection', '#goals-close'], ['#settings-colors-btn', 'colors', '#colors-close'],
    ['#settings-effects-btn', 'effects', '#effects-close'], ['#settings-sounds-btn', 'sounds', '#sounds-close'],
    ['#settings-rewards-btn', 'rewards', '#rewards-close'], ['#settings-help-btn', 'help', '#help-close'],
  ]) {
    await click(page, button); await settle(page);
    await look(name);
    if (name === 'collection') {
      await click(page, '#reset-btn'); await settle(page);
      await look('reset');
      await click(page, '#reset-cancel'); await settle(page);
    }
    await click(page, close); await settle(page);
  }
  await click(page, '#settings-replay-btn'); await settle(page);
  await look('replay bar');
  return found;
}

/** Touch events through the browser's input pipeline, as a finger makes them. */
async function drag(page, from, to, steps = 8) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await touch('touchStart', from);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', { x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
  }
  await touch('touchEnd');
  await cdp.detach();
}

/** Play the case's moves up to `upTo` (not included), by the hook. */
async function playTo(page, from, upTo) {
  for (const move of MOVES.slice(from, upTo)) await playMove(page, move);
}

/**
 * Where the cube is once it has stopped moving. At game speed 0 a move resolves at once, but the
 * cubes still slide to their places over some frames: a finger waits for them, and so does the test.
 */
async function still(page, ref) {
  let last = await at(page, ref);
  for (;;) {
    await page.waitForTimeout(100);
    const now = await at(page, ref);
    if (Math.abs(now.x - last.x) < 0.5 && Math.abs(now.y - last.y) < 0.5) return now;
    last = now;
  }
}

/** Make the case's move `i` with two taps, and check the game played it as the fixture did. */
async function tapMove(page, i) {
  const { c1, c2 } = MOVES[i];
  await still(page, c2);
  const p1 = await still(page, c1);
  await page.touchscreen.tap(p1.x, p1.y);
  expect(await selected(page)).toEqual(c1);
  const p2 = await at(page, c2);
  await page.touchscreen.tap(p2.x, p2.y);
  await page.waitForFunction(() => !window.__boxedIn.isProcessing(), null, { polling: 5 });
  const { move, ...expected } = CASE.steps[i];
  expect(await readState(page)).toEqual(expected);
  expect(await selected(page)).toBeNull();
}

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [name, viewport] of Object.entries(TABLETS)) {
    test(`${name}: every control is at least ${TARGET} px, and Settings fits without scrolling`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page);
      await click(page, '#menu-button'); await settle(page);
      const content = await page.locator('#settings-content').evaluate((e) => ({ client: e.clientHeight, scroll: e.scrollHeight }));
      expect(content.scroll).toBeLessThanOrEqual(content.client);
      for (const id of ['settings-goals-btn', 'settings-rewards-btn', 'settings-help-btn']) {
        await expect(page.locator(`#${id}`)).toBeInViewport({ ratio: 1 });
      }
      await click(page, '#menu-button'); await settle(page);
      expect(await smallTargetsEverywhere(page)).toEqual({});
    });
  }

  test('select and swap by touch alone, across two edges, before and after turning the tablet', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize(TABLETS['iPad mini, portrait']);
    await open(page);
    await playTo(page, 0, 13);
    await tapMove(page, 13); // floor ↔ right

    // Turn it: the camera refits, and taps still find their cubes.
    await page.setViewportSize(TABLETS['iPad mini, landscape']);
    await page.waitForTimeout(300);
    await playTo(page, 14, 18);
    await tapMove(page, 18); // left ↔ floor

    // A tap on a cube selects it, a tap off the board lets it go.
    const p = await still(page, MOVES[19].c1);
    await page.touchscreen.tap(p.x, p.y);
    expect(await selected(page)).toEqual(MOVES[19].c1);
    await page.touchscreen.tap(30, TABLETS['iPad mini, landscape'].height / 2); // left of the board
    expect(await selected(page)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('on a phone in portrait, the smaller cubes still select and swap by touch', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page);
    await playTo(page, 0, 13);
    await tapMove(page, 13); // floor ↔ right
  });

  test('a drag across the board selects nothing', async ({ page }) => {
    await page.setViewportSize(TABLETS['iPad mini, landscape']);
    await open(page);
    const p = await still(page, MOVES[0].c1);
    await drag(page, p, { x: p.x + 60, y: p.y + 40 });
    expect(await selected(page)).toBeNull();
    // ...while the same finger, kept still, selects.
    await drag(page, p, p, 1);
    expect(await selected(page)).toEqual(MOVES[0].c1);
  });

  test('the Collection scrolls by touch, and its stats fold away until tapped', async ({ page }) => {
    await page.setViewportSize(TABLETS['iPad mini, landscape']);
    await open(page, { boxedIn_families: BIG });
    await click(page, '#menu-button');
    await click(page, '#settings-goals-btn'); await settle(page);

    const fold = page.locator('#goals-stats-fold');
    await expect(fold).not.toHaveAttribute('open');
    await expect(page.locator('#goals-stats')).toBeHidden();
    const list = page.locator('#goals-list');
    const box = await list.boundingBox();
    const listHeight = box.height;
    await drag(page, { x: box.x + box.width / 2, y: box.y + box.height - 20 }, { x: box.x + box.width / 2, y: box.y + 20 }, 12);
    await expect.poll(() => list.evaluate((e) => e.scrollTop)).toBeGreaterThan(100);

    const summary = await fold.locator('summary').boundingBox();
    await page.touchscreen.tap(summary.x + summary.width / 2, summary.y + summary.height / 2);
    await expect(fold).toHaveAttribute('open');
    await expect(page.locator('#goals-stats .stat-item').first()).toBeVisible();
    // Open, the stats take their room from the list.
    expect((await list.boundingBox()).height).toBeLessThan(listHeight);
  });

  for (const name of ['iPad mini, portrait', 'iPad mini, landscape', 'iPad Pro 11, landscape']) {
    test(`${name}: the NEW RECORD card sits beside the title, off the board`, async ({ page }) => {
      await page.setViewportSize(TABLETS[name]);
      await open(page, { boxedIn_goals: RECORD_GOALS });
      await playTo(page, 0, 11);
      const card = page.locator('#ui-layer .record-flash');
      await expect(card).toHaveCount(1);
      await expect(card).toHaveClass(/record-corner/);
      // Its layout box (the animation only scales it, from its top left corner).
      const rect = await card.evaluate((e) => {
        const layer = e.offsetParent.getBoundingClientRect();
        return { left: layer.left + e.offsetLeft, top: layer.top + e.offsetTop, right: layer.left + e.offsetLeft + e.offsetWidth, bottom: layer.top + e.offsetTop + e.offsetHeight };
      });
      const title = await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('#ui-layer h1'));
        return range.getBoundingClientRect().left;
      });
      expect(rect.right).toBeLessThan(title);
      // No cube within half a cube of it: their centers are at least that far out.
      const cubes = await page.evaluate(() => window.__boxedIn.cubes());
      const near = [];
      for (const c of cubes) {
        const p = await at(page, c);
        if (p.x > rect.left - 30 && p.x < rect.right + 30 && p.y > rect.top - 30 && p.y < rect.bottom + 30) near.push(c);
      }
      expect(near).toEqual([]);
    });
  }

  for (const [name, viewport] of [['iPad mini, portrait', TABLETS['iPad mini, portrait']], ['a phone, portrait', PHONE]]) {
    test(`${name}: the replay bar wraps on screen, with the move indicator and the toast above it`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page);
      await playTo(page, 0, 3);
      await click(page, '#menu-button');
      await click(page, '#settings-replay-btn'); await settle(page);
      const bar = await page.locator('#replay-bar').boundingBox();
      expect(bar.height).toBeGreaterThan(2 * TARGET); // two rows or more
      for (const button of await page.locator('#replay-bar button, #replay-slider').all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
      const above = await page.evaluate(() => ['replay-move-indicator', 'goal-toast'].map((id) =>
        innerHeight - parseFloat(getComputedStyle(document.getElementById(id)).bottom)));
      for (const bottom of above) expect(bottom).toBeLessThanOrEqual(bar.y);
      await expect(page.locator('.controls')).toBeHidden();
    });
  }

  test('on a phone in portrait the card stays under the HUD, clear of the title', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page, { boxedIn_goals: RECORD_GOALS });
    await playTo(page, 0, 11);
    const card = page.locator('#ui-layer .record-flash');
    await expect(card).toHaveCount(1);
    await expect(card).not.toHaveClass(/record-corner/);
    const top = await card.evaluate((e) => e.offsetParent.getBoundingClientRect().top + e.offsetTop);
    const title = await page.locator('#ui-layer h1').boundingBox();
    expect(top).toBeGreaterThan(title.y + title.height);
  });

  test('the controls line speaks of taps in portrait, and stays out of the way in landscape', async ({ page }) => {
    await page.setViewportSize(TABLETS['iPad mini, portrait']);
    await open(page);
    await expect(page.locator('.controls')).toBeVisible();
    await expect(page.locator('.controls .hint-touch')).toBeVisible();
    await expect(page.locator('.controls .hint-touch')).toHaveText(/^Tap a cube, then tap a neighbor to swap/);
    await expect(page.locator('.controls .hint-mouse')).toBeHidden();
    await page.setViewportSize(TABLETS['iPad mini, landscape']);
    await expect(page.locator('.controls')).toBeHidden();
  });
});

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the controls keep their 0.9 sizes and the controls line its keys', async ({ page }) => {
    await open(page);
    await click(page, '#menu-button'); await settle(page);
    // 0.9's ... button is 40 px wide, and Settings is one column.
    expect((await page.locator('#settings-colors-btn').boundingBox()).width).toBe(40);
    const goals = await page.locator('#settings-goals-btn').boundingBox();
    const symbols = await page.locator('#toggle-symbols').boundingBox();
    expect(goals.y).toBeGreaterThan(symbols.y);
    await expect(page.locator('.controls .hint-mouse')).toBeVisible();
    await expect(page.locator('.controls .hint-mouse')).toContainText('R = replay, Space = auto-play');
    await expect(page.locator('.controls .hint-touch')).toBeHidden();
  });
});
