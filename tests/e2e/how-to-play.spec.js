import { test, expect } from '@playwright/test';
import { useOfflineAssets } from './driver.js';

/**
 * The how-to-play screen (2.6), game only, with real mouse, touch and keyboard input: it opens by
 * itself on a first visit (and for a player whose save is from 0.9), keeps clicks off the board
 * while open, closes every way it offers without a click reaching the board, never opens by itself
 * again, and from the menu describes the rules in play.
 */
// A big window: the board then reaches out past the panel, so a click outside the panel can land on a cube.
test.use({ hasTouch: true, viewport: { width: 1920, height: 1080 } });

const SEED = 1000;
const overlay = (page) => page.locator('#help-overlay');
const seen = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('boxedIn_settings') ?? '{}').howToPlaySeen);
const selected = (page) => page.evaluate(() => window.__boxedIn.selected());

/** Load the game with `saved` in localStorage on the first load only (a reload keeps what the game saved). */
async function open(page, saved = {}) {
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, saved }) => {
    Date.now = () => seed;
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, JSON.stringify(v));
  }, { seed: SEED, saved });
  await page.goto('/index.html');
  await page.waitForTimeout(1000);
}

/** A cube whose center on screen is behind the help panel (`behind`) or clear of it, and that center. */
async function cubeByPanel(page, behind) {
  const box = await page.locator('#help-panel').boundingBox();
  const cubes = await page.evaluate(() => window.__boxedIn.cubes());
  for (const c of cubes) {
    const ref = { plane: c.plane, gx: c.gx, gy: c.gy, gz: c.gz };
    const pos = await page.evaluate((r) => window.__boxedIn.cubeScreenPos(r), ref);
    const m = behind ? -20 : 20; // well inside, or well clear
    const inside = pos.x > box.x - m && pos.x < box.x + box.width + m && pos.y > box.y - m && pos.y < box.y + box.height + m;
    if (inside === behind) return { ref, pos };
  }
  throw new Error(`no cube ${behind ? 'behind' : 'clear of'} the panel`);
}

test('a first visit opens it; it keeps clicks off the board, and never opens by itself again', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await expect(overlay(page)).toHaveClass(/visible/);
  // The default rules: match 4, 8-neighbor swaps.
  await expect(page.locator('#help-body')).toContainText('Match 4 or more');
  await expect(page.locator('#help-body')).toContainText('diagonals too');
  await expect(page.locator('#help-body .help-diagram polygon.help-pick')).toHaveCount(6);
  expect(await seen(page)).toBeFalsy(); // nothing saved until it is closed

  // A click on the panel, right over a cube, does nothing.
  const behind = await cubeByPanel(page, true);
  await page.mouse.click(behind.pos.x, behind.pos.y);
  await expect(overlay(page)).toHaveClass(/visible/);
  expect(await selected(page)).toBeNull();

  await page.click('#help-play');
  await expect(overlay(page)).not.toHaveClass(/visible/);
  expect(await seen(page)).toBe(true);

  // Now the board takes clicks.
  const ref = { plane: 'left', gx: -1, gy: 2, gz: 2 };
  const pos = await page.evaluate((r) => window.__boxedIn.cubeScreenPos(r), ref);
  await page.mouse.click(pos.x, pos.y);
  expect(await selected(page)).toMatchObject(ref);

  await page.reload();
  await page.waitForTimeout(1000);
  await expect(overlay(page)).not.toHaveClass(/visible/);
  expect(errors).toEqual([]);
});

const CLOSERS = {
  '✕ button': (page) => page.click('#help-close'),
  'Escape': (page) => page.keyboard.press('Escape'),
  'a tap on Got it': (page) => page.tap('#help-play'),
  'a click outside the panel, over a cube': async (page, outside) => page.mouse.click(outside.pos.x, outside.pos.y),
  'a tap outside the panel, over a cube': async (page, outside) => page.touchscreen.tap(outside.pos.x, outside.pos.y),
};
for (const [name, close] of Object.entries(CLOSERS)) {
  test(`it closes with ${name}, and nothing reaches the board`, async ({ page }) => {
    await open(page);
    await expect(overlay(page)).toHaveClass(/visible/);
    const outside = await cubeByPanel(page, false);
    await close(page, outside);
    await expect(overlay(page)).not.toHaveClass(/visible/);
    await page.waitForTimeout(600); // past the touch-to-mouse guard, and any click a tap makes
    expect(await selected(page)).toBeNull();
    expect(await seen(page)).toBe(true);
    // The same cube takes a click now.
    await page.mouse.click(outside.pos.x, outside.pos.y);
    expect(await selected(page)).toMatchObject(outside.ref);
  });
}

test('from the menu it describes the rules in play, and closing it goes back to the menu', async ({ page }) => {
  await open(page, { boxedIn_settings: { minMatchSize: 3, swapMode: 'neumann', soundEnabled: false, howToPlaySeen: true } });
  await expect(overlay(page)).not.toHaveClass(/visible/);
  await page.click('#menu-button');
  await page.click('#settings-help-btn');
  await expect(overlay(page)).toHaveClass(/visible/);
  await expect(page.locator('#help-body')).toContainText('Match 3 or more');
  await expect(page.locator('#help-body')).toContainText('above, below or beside');
  await page.click('#help-close');
  await expect(page.locator('#settings-overlay')).toHaveClass(/visible/);

  await page.click('#toggle-match-mode'); // 3 -> 4
  await page.click('#toggle-swap-mode');  // 4-neighbor -> 8-neighbor
  await page.click('#settings-help-btn');
  await expect(page.locator('#help-body')).toContainText('Match 4 or more');
  await expect(page.locator('#help-body')).toContainText('diagonals too');
  await page.keyboard.press('Escape');
  await expect(overlay(page)).not.toHaveClass(/visible/);
  await expect(page.locator('#settings-overlay')).toHaveClass(/visible/);
});

test('a player whose save is from 0.9 sees it once, and keeps every saved setting', async ({ page }) => {
  const settings09 = { soundEnabled: false, usingNumbers: true, swapMode: 'free', minMatchSize: 5, colorCount: 7 };
  await open(page, {
    boxedIn_settings: settings09,
    boxedIn_goals: { shapes: {}, stats: { lifetimeScore: 4321, totalMatches: 12 } },
  });
  await expect(overlay(page)).toHaveClass(/visible/);
  await expect(page.locator('#help-body')).toContainText('Match 5 or more');
  await expect(page.locator('#help-body')).toContainText('any other cube');
  await page.click('#help-play');
  await page.reload();
  await page.waitForTimeout(1000);
  await expect(overlay(page)).not.toHaveClass(/visible/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('boxedIn_settings')));
  expect(saved).toMatchObject({ ...settings09, howToPlaySeen: true });
  await expect(page.locator('#score')).toHaveText('Score: 4,321');
});
