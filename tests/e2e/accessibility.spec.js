import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { COLORBLIND_COLORS } from '../../src/core/rewards.js';
import { loadGame, playMove, useOfflineAssets } from './driver.js';

/**
 * Accessibility (2.11) in the page, game only:
 * - Settings › Effects › Reduce Motion: Auto follows the system's prefers-reduced-motion, also when
 *   it changes during play; On and Off override it and are saved. While motion is reduced, Spinning
 *   Cubes and Particles are held off, play makes no particles, the stars stand still, and every
 *   popup the page animates only fades (one transform held, no movement); the toast does not slide.
 * - The Colorblind-safe palette, from the Colors panel and from Level & Rewards at level 1.
 */
const SEED = 1000;
const SETTINGS = { colorCount: 6, minMatchSize: 4, swapMode: 'moore' };
const MOVES = loadFixtures().find((f) => f.seed === SEED).cases.find((c) => c.id === 's1000-c6-m4-moore').steps.map((s) => s.move);
// The fixture's eleventh move scores 284 points with a bonus, beating this best move of 200 (a record celebrated).
const GOALS = { shapes: {}, stats: { totalCubesCleared: 100, totalMatches: 20, maxCombo: 9, boxedInBonuses: 0, lifetimeScore: 1000,
  bestMovePoints: 200, bestMoveCubes: 99 } };
/** Every popup the page animates in those eleven moves (a bonus popup's class also names the bonus). */
const POPUPS = ['blocks-popup', 'chain-score-flash', 'combo-multiplier', 'record-flash', 'bonus-message'];
const popupKind = (cls) => cls.split(' ')[0];

const click = (page, sel) => page.locator(sel).dispatchEvent('click');
const motion = (page) => page.evaluate(() => window.__boxedIn.motion());
const savedSettings = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('boxedIn_settings')));

/**
 * Open the game with `settings` saved on the first load only (a reload keeps what the game saved),
 * the system's reduced-motion preference `system`, and every Element.animate call recorded
 * (window.__animations: the element's class and its keyframes).
 */
async function open(page, { settings = {}, system = 'no-preference' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: system });
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings, goals }) => {
    Date.now = () => seed;
    window.__animations = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, opts) {
      window.__animations.push({ cls: String(this.className), frames: JSON.parse(JSON.stringify(frames)) });
      return animate.call(this, frames, opts);
    };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false, howToPlaySeen: true }));
    localStorage.setItem('boxedIn_goals', JSON.stringify(goals));
  }, { seed: SEED, settings: { ...SETTINGS, ...settings }, goals: GOALS });
  await loadGame(page, '/index.html');
  return errors;
}

async function openEffects(page) {
  await click(page, '#menu-button');
  await click(page, '#settings-effects-btn');
  await expect(page.locator('#effects-overlay')).toHaveClass(/visible/);
}

async function closeEffects(page) {
  await click(page, '#effects-close');
  await click(page, '#menu-button');
}

/** The distinct transforms in an animation's keyframes, and whether any keyframe moves `top`. */
const movement = ({ frames }) => ({ transforms: new Set(frames.map((f) => f.transform ?? 'none')).size, top: frames.some((f) => 'top' in f) });

/** Play `n` moves, sampling the live particles after each; then the star drift over half a second. */
async function play(page, n) {
  const particles = [];
  for (const move of MOVES.slice(0, n)) {
    await playMove(page, move);
    particles.push((await motion(page)).particles);
  }
  const before = (await motion(page)).stars;
  await page.waitForTimeout(500);
  const drift = (await motion(page)).stars - before;
  const animations = await page.evaluate(() => window.__animations);
  return { particles, drift, animations };
}

test('Auto follows the system at load and while playing, holding Spinning Cubes and Particles off', async ({ page }) => {
  const errors = await open(page, { settings: { flairSpinningCubes: true, flairParticleDensity: 'high' }, system: 'reduce' });
  expect((await motion(page)).reduced).toBe(true);
  await expect(page.locator('body')).toHaveClass(/reduce-motion/);

  await openEffects(page);
  await expect(page.locator('#toggle-reduce-motion')).toHaveText('Auto (On)');
  for (const id of ['#toggle-spinning', '#toggle-particles']) {
    await expect(page.locator(id)).toHaveText('Off');
    await expect(page.locator(id)).toBeDisabled();
  }
  await page.locator('#toggle-spinning').dispatchEvent('touchend'); // a touch reaches a disabled button
  expect(await savedSettings(page)).toMatchObject({ flairSpinningCubes: true, flairParticleDensity: 'high' });
  await closeEffects(page);

  // The player turns reduced motion off in the system while the game runs.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(async () => (await motion(page)).reduced).toBe(false);
  await expect(page.locator('body')).not.toHaveClass(/reduce-motion/);
  await openEffects(page);
  await expect(page.locator('#toggle-reduce-motion')).toHaveText('Auto (Off)');
  await expect(page.locator('#toggle-spinning')).toHaveText('On'); // the saved choices come back
  await expect(page.locator('#toggle-particles')).toHaveText('High');
  await expect(page.locator('#toggle-spinning')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('Reduce Motion cycles Auto, On and Off, is saved, survives a reload, and Reset Defaults sets Auto', async ({ page }) => {
  const errors = await open(page, { system: 'reduce' });
  expect((await savedSettings(page)).reduceMotion).toBeUndefined(); // loading writes nothing
  await openEffects(page);
  const btn = page.locator('#toggle-reduce-motion');

  await click(page, '#toggle-reduce-motion');
  await expect(btn).toHaveText('On');
  expect([(await savedSettings(page)).reduceMotion, (await motion(page)).reduced]).toEqual(['on', true]);

  await click(page, '#toggle-reduce-motion');
  await expect(btn).toHaveText('Off');
  expect([(await savedSettings(page)).reduceMotion, (await motion(page)).reduced]).toEqual(['off', false]);
  await expect(page.locator('body')).not.toHaveClass(/reduce-motion/); // Off wins over the system
  await expect(page.locator('#toggle-spinning')).toBeEnabled();

  await page.reload();
  await page.waitForFunction(() => window.__boxedIn);
  expect((await motion(page)).reduced).toBe(false);
  await openEffects(page);
  await expect(btn).toHaveText('Off');

  await click(page, '#effects-reset');
  await expect(btn).toHaveText('Auto (On)');
  expect([(await savedSettings(page)).reduceMotion, (await motion(page)).reduced]).toEqual(['auto', true]);
  await click(page, '#toggle-reduce-motion');
  await click(page, '#toggle-reduce-motion');
  await click(page, '#toggle-reduce-motion');
  await expect(btn).toHaveText('Auto (On)');
  expect(errors).toEqual([]);
});

test('while motion is reduced, play makes no particles, the stars stand still and popups only fade', async ({ page }) => {
  const errors = await open(page, { settings: { reduceMotion: 'on', flairSpinningCubes: true } });
  const { particles, drift, animations } = await play(page, 11);
  expect(particles).toEqual(particles.map(() => 0));
  expect(drift).toBe(0);

  expect(new Set(animations.map((a) => popupKind(a.cls)))).toEqual(new Set(POPUPS));
  for (const a of animations) expect(movement(a), `${a.cls}: ${JSON.stringify(a.frames)}`).toEqual({ transforms: 1, top: false });
  expect(errors).toEqual([]);
});

test('with motion not reduced the same play makes particles, the stars drift and popups move', async ({ page }) => {
  const errors = await open(page);
  const { particles, drift, animations } = await play(page, 11);
  expect(Math.max(...particles)).toBeGreaterThan(0);
  expect(drift).toBeGreaterThan(0);
  const moving = new Set(animations.filter((a) => movement(a).transforms > 1).map((a) => popupKind(a.cls)));
  expect(moving).toEqual(new Set(POPUPS));
  expect(errors).toEqual([]);
});

test('while motion is reduced the toast and the level fade without sliding or growing', async ({ page }) => {
  const errors = await open(page, { settings: { reduceMotion: 'on' } });
  const styles = () => page.evaluate(() => {
    const toast = document.getElementById('goal-toast'), level = document.getElementById('level-display');
    const transition = getComputedStyle(toast).transitionProperty;
    // The end of each state, not a moment of its transition.
    toast.style.transition = level.style.transition = 'none';
    const read = () => [getComputedStyle(toast).transform, getComputedStyle(level).transform];
    const hidden = read();
    toast.classList.add('visible'); level.classList.add('level-up');
    const shown = read();
    toast.classList.remove('visible'); level.classList.remove('level-up');
    toast.style.transition = level.style.transition = '';
    return { hidden, shown, transition };
  });
  const reduced = await styles();
  expect(reduced.shown).toEqual(reduced.hidden);
  expect(reduced.transition).toBe('opacity');

  await openEffects(page);
  await click(page, '#toggle-reduce-motion'); // Off
  const full = await styles();
  expect(full.shown[0]).not.toEqual(full.hidden[0]);
  expect(full.shown[1]).not.toEqual(full.hidden[1]);
  expect(errors).toEqual([]);
});

test('the Colorblind-safe palette, from the Colors panel and from Level & Rewards at level 1', async ({ page }) => {
  const errors = await open(page);
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const savedColors = () => page.evaluate(() => JSON.parse(localStorage.getItem('boxedIn_colors'))?.colors);

  await click(page, '#menu-button');
  await click(page, '#settings-colors-btn');
  await click(page, '#colors-colorblind');
  expect(await savedColors()).toEqual(COLORBLIND_COLORS);
  for (const [key, value] of Object.entries(COLORBLIND_COLORS)) {
    await expect(page.locator(`#colors-list input[data-key="${key}"]`)).toHaveValue(hex(value));
  }
  await click(page, '#colors-reset');
  await click(page, '#colors-close');

  await click(page, '#settings-rewards-btn');
  const choice = page.locator('.reward-choice[data-kind="palette"][data-id="colorblind"]');
  await expect(choice).toHaveText(/Colorblind-safe/);
  await expect(choice).toBeEnabled();
  await expect(choice).not.toHaveClass(/locked|active/);
  await choice.dispatchEvent('click');
  await expect(choice).toHaveClass(/active/);
  expect(await savedColors()).toEqual(COLORBLIND_COLORS);
  expect(errors).toEqual([]);
});
