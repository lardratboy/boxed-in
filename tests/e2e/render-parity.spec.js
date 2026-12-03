import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { ORIGINAL_REFILL_FIX, installOriginalHook, patchOriginal, useOfflineAssets } from './driver.js';

/**
 * Render parity: the refactored page draws exactly the same pixels as the original.
 * Since 2.5 the original is served with that step's smart-refill fix (ORIGINAL_REFILL_FIX),
 * so both pages deal and refill the same colors; the renderer itself is the original's.
 *
 * Rendering is made deterministic on both pages: Math.random is seeded (starfield,
 * particles), requestAnimationFrame and performance.now are replaced so the test steps
 * frames itself, and the WebGL buffer is copied in the same task that drew it. HUD and
 * popup layers are hidden (they animate on real time). The original is deterministic
 * under this harness: it reproduces its own frames exactly.
 */
test.describe.configure({ timeout: 120_000 });

const fixture = loadFixtures().find((f) => f.seed === 1000);
const CASE = fixture.cases.find((c) => c.id === 's1000-c6-m3-neumann');

async function frames(page, url, extraSettings) {
  await useOfflineAssets(page);
  if (url.startsWith('/original/')) await patchOriginal(page, ORIGINAL_REFILL_FIX);
  await page.addInitScript(({ seed, settings }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false, howToPlaySeen: true }));
    let s = 12345; // mulberry32
    Math.random = () => {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let now = 0;
    const queue = [];
    window.requestAnimationFrame = (fn) => { queue.push(fn); return queue.length; };
    window.cancelAnimationFrame = () => {};
    performance.now = () => now;
    /** Run n frames, then return the canvas as a PNG data URL. */
    window.__frames = (n) => {
      for (let i = 0; i < n; i++) { now += 16; queue.splice(0).forEach((f) => f(now)); }
      const gl = document.querySelector('canvas');
      const copy = document.createElement('canvas');
      copy.width = gl.width; copy.height = gl.height;
      copy.getContext('2d').drawImage(gl, 0, 0);
      return copy.toDataURL();
    };
    const style = document.createElement('style');
    style.textContent = '#ui-layer,#bonus-container,.blocks-popup,.chain-score-flash,#goal-toast,#combo-display,#replay-bar{visibility:hidden!important}';
    document.documentElement.appendChild(style);
  }, { seed: fixture.seed, settings: { ...CASE.settings, ...extraSettings } });

  await page.goto(url);
  await installOriginalHook(page);
  await page.waitForTimeout(1000);
  await page.evaluate(() => { window.__boxedIn.setGameSpeed(0); window.__boxedIn.setUserInteracted(true); });

  const shots = [];
  const shot = async (label, n) => shots.push([label, await page.evaluate((k) => window.__frames(k), n)]);
  await shot('start', 90);
  for (const [i, step] of CASE.steps.slice(0, 4).entries()) {
    await page.evaluate((m) => window.__boxedIn.swap(m), step.move);
    await page.waitForFunction(() => !window.__boxedIn.isProcessing(), null, { polling: 5 });
    await shot(`move ${i + 1} +2 frames`, 2);   // refills sliding in, particles flying
    await shot(`move ${i + 1} +8 frames`, 6);
    await shot(`move ${i + 1} at rest`, 120);
  }
  await page.mouse.click(640, 430);
  await shot('selected +5', 5);                 // cursor pulse
  await shot('selected +17', 12);
  for (const [w, h] of [[390, 844], [1600, 600]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);             // resize handler refits the camera
    await shot(`resized ${w}x${h}`, 3);
  }
  return shots;
}

const VARIANTS = {
  defaults: {},
  'spinning cubes, numbers, high particles, no flash, no stars':
    { flairSpinningCubes: true, usingNumbers: true, flairParticleDensity: 'high', flairMatchFlash: false, flairStarfield: false },
};

for (const [name, settings] of Object.entries(VARIANTS)) {
  test(`renders the same pixels as the original: ${name}`, async ({ browser }) => {
    const [a, b] = [await browser.newPage(), await browser.newPage()];
    const [original, ours] = await Promise.all([
      frames(a, '/original/boxed-in.html', settings), frames(b, '/index.html', settings),
    ]);
    const differing = original.filter(([, png], i) => png !== ours[i][1]).map(([label]) => label);
    expect(differing).toEqual([]);
    expect(new Set(original.map(([, png]) => png)).size, 'frames actually change').toBe(original.length);
  });
}
