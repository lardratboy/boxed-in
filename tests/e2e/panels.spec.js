import { test, expect } from '@playwright/test';
import { canonicalSignature } from '../../src/core/polyomino.js';
import { polyominoes } from '../unit/polyominoes.js';
import { loadFixtures } from '../fixtures/fixtures.js';
import { loadGame, playMove, useOfflineAssets } from './driver.js';

/**
 * Panel polish (2.14), game only, with real keys, clicks and scrolling:
 *  - Escape closes the panel on top, whichever it is, one per press: a panel opened from Settings
 *    goes back to Settings, the reset dialog back to the Collection, then Settings closes. In
 *    replay, Escape closes an open panel first and leaves replay only when none is open.
 *  - A panel's list fades at the bottom while there is more below it, and not at its end or when it
 *    all fits: Settings in a laptop-sized window, the Collection as it renders more cards, How to Play.
 */
const SETTINGS = { colorCount: 6, minMatchSize: 4, swapMode: 'moore', soundEnabled: false, howToPlaySeen: true };
/** The fixture for that seed and these settings: its moves give replay something to show. */
const MOVES = loadFixtures().find((f) => f.seed === 1000).cases.find((c) => c.id === 's1000-c6-m4-moore').steps.map((s) => s.move);
/** Every free polyomino of 3 to 8 cells, as a saved collection: 531 families (collection.spec.js). */
const BIG = (() => {
  const sigs = [...new Set(polyominoes(8).filter((p) => p.length >= 3).map(canonicalSignature))];
  return Object.fromEntries(sigs.map((sig, d) => [sig, { n: 1 + (d % 7), b: (1 << (d % 6)) | (1 << 8) | (1 << 18), d }]));
})();

async function open(page, saved = {}) {
  await useOfflineAssets(page);
  await page.addInitScript(({ settings, saved }) => {
    Date.now = () => 1000;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify(settings));
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, JSON.stringify(v));
  }, { settings: SETTINGS, saved });
  await loadGame(page, '/index.html');
}

/** The overlays open now (class `visible`), in page order. */
const openPanels = (page) => page.evaluate(() => [...document.querySelectorAll('[id$="-overlay"], #reset-confirm')]
  .filter((e) => e.classList.contains('visible')).map((e) => e.id));
const escape = async (page) => { await page.keyboard.press('Escape'); await page.waitForTimeout(350); };

/** Each panel the Settings panel opens: its button there, and its overlay. */
const FROM_SETTINGS = {
  Collection: ['#settings-goals-btn', 'goals-overlay'],
  Colors: ['#settings-colors-btn', 'colors-overlay'],
  Effects: ['#settings-effects-btn', 'effects-overlay'],
  Sounds: ['#settings-sounds-btn', 'sounds-overlay'],
  'Level & Rewards': ['#settings-rewards-btn', 'rewards-overlay'],
  'How to Play': ['#settings-help-btn', 'help-overlay'],
};

test.describe('Escape', () => {
  test.use({ viewport: { width: 1440, height: 1100 } });

  for (const [name, [button, overlay]] of Object.entries(FROM_SETTINGS)) {
    test(`closes ${name}, then Settings, one per press`, async ({ page }) => {
      await open(page);
      await page.click('#menu-button');
      await page.click(button);
      expect(await openPanels(page)).toEqual(expect.arrayContaining(['settings-overlay', overlay]));

      await escape(page);
      expect(await openPanels(page)).toEqual(['settings-overlay']);
      await escape(page);
      expect(await openPanels(page)).toEqual([]);
      await expect(page.locator('#menu-button')).not.toHaveClass(/open/);
      await escape(page); // nothing open: nothing happens
      expect(await openPanels(page)).toEqual([]);
      expect(await page.evaluate(() => window.__boxedIn.selected())).toBeNull();
    });
  }

  test('closes the reset dialog without resetting, then the Collection, then Settings', async ({ page }) => {
    await open(page, { boxedIn_goals: { shapes: {}, stats: { lifetimeScore: 5000 } } });
    await page.click('#menu-button');
    await page.click('#settings-goals-btn');
    await page.click('#reset-btn');
    await expect(page.locator('#reset-confirm')).toHaveClass(/visible/);

    await escape(page);
    expect(await openPanels(page)).toEqual(['settings-overlay', 'goals-overlay']);
    await expect(page.locator('#score')).toHaveText('Score: 5,000');
    await escape(page);
    expect(await openPanels(page)).toEqual(['settings-overlay']);
    await escape(page);
    expect(await openPanels(page)).toEqual([]);
  });

  test('closes How to Play on a first visit, and it stays seen', async ({ page }) => {
    await useOfflineAssets(page);
    await page.addInitScript(() => { localStorage.clear(); });
    await page.goto('/index.html');
    await expect(page.locator('#help-overlay')).toHaveClass(/visible/);
    await escape(page);
    expect(await openPanels(page)).toEqual([]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('boxedIn_settings')).howToPlaySeen)).toBe(true);
  });

  test('in replay, closes an open panel first and leaves replay only when none is open', async ({ page }) => {
    await open(page);
    for (const move of MOVES.slice(0, 2)) await playMove(page, move);
    await page.keyboard.press('r');
    await expect(page.locator('#replay-bar')).toBeVisible();
    await page.click('#menu-button');
    await page.click('#settings-effects-btn');

    await escape(page);
    expect(await openPanels(page)).toEqual(['settings-overlay']);
    await expect(page.locator('#replay-bar')).toBeVisible();
    await escape(page);
    expect(await openPanels(page)).toEqual([]);
    await expect(page.locator('#replay-bar')).toBeVisible();
    await escape(page);
    await expect(page.locator('#replay-bar')).toBeHidden();
  });

  test('typed into a form field, does nothing', async ({ page }) => {
    await open(page);
    await page.click('#menu-button');
    await page.click('#settings-colors-btn');
    await page.locator('#colors-list input').first().focus();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
    expect(await openPanels(page)).toEqual(expect.arrayContaining(['colors-overlay']));
  });
});

test.describe('the fade under a panel\'s list', () => {
  const faded = (page, id) => page.locator(`#${id}`).evaluate((e) => ({
    more: e.classList.contains('more-below'),
    mask: getComputedStyle(e).maskImage ?? getComputedStyle(e).webkitMaskImage,
  }));
  const scrollToEnd = (page, id) => page.locator(`#${id}`).evaluate((e) => { e.scrollTop = e.scrollHeight; });

  test('Settings in a 1440×900 window fades until scrolled to its end, and How to Play shows whole', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await page.click('#menu-button');
    await page.waitForTimeout(400);
    expect(await faded(page, 'settings-content')).toEqual({ more: true, mask: expect.stringContaining('linear-gradient') });

    await scrollToEnd(page, 'settings-content');
    await page.waitForTimeout(100);
    expect(await faded(page, 'settings-content')).toEqual({ more: false, mask: 'none' });
    await expect(page.locator('#settings-help-btn')).toBeInViewport({ ratio: 1 });

    // Back up: the fade returns.
    await page.mouse.move(720, 400);
    await page.mouse.wheel(0, -200);
    await expect.poll(async () => (await faded(page, 'settings-content')).more).toBe(true);
  });

  test('Settings that fits has no fade, and a smaller window brings it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1100 });
    await open(page);
    await page.click('#menu-button');
    await page.waitForTimeout(400);
    expect((await faded(page, 'settings-content')).more).toBe(false);
    await page.setViewportSize({ width: 1440, height: 800 });
    await expect.poll(async () => (await faded(page, 'settings-content')).more).toBe(true);
  });

  test('the Collection fades while cards are left, as it renders more of them, and not at the end', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { boxedIn_families: BIG });
    await page.click('#menu-button');
    await page.click('#settings-goals-btn');
    await page.waitForTimeout(400);
    expect((await faded(page, 'goals-list')).more).toBe(true);
    // Scroll to the end again and again: each time more cards render, the fade stays, until all 531 are in.
    for (let i = 0; i < 30 && await page.locator('#goals-list .family-card').count() < 531; i++) {
      await scrollToEnd(page, 'goals-list');
      await page.waitForTimeout(150);
    }
    await expect(page.locator('#goals-list .family-card')).toHaveCount(531);
    await scrollToEnd(page, 'goals-list');
    await expect.poll(async () => (await faded(page, 'goals-list')).more).toBe(false);
  });

  test('How to Play fades in a short window, and its end shows whole', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await open(page);
    await page.click('#menu-button');
    await page.click('#settings-help-btn');
    await page.waitForTimeout(400);
    expect((await faded(page, 'help-body')).more).toBe(true);
    await scrollToEnd(page, 'help-body');
    await expect.poll(async () => (await faded(page, 'help-body')).more).toBe(false);
  });
});
