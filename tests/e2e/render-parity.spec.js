import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { loadFixtures } from '../fixtures/fixtures.js';
import { ORIGINAL_REFILL_FIX, installOriginalHook, patchOriginal, useOfflineAssets } from './driver.js';
import { againstOriginal, reference } from './golden.js';

/**
 * Render parity: the game draws the frames it was recorded drawing, pixel for pixel. Since 2.10
 * (three.js r128 to the current release) the game no longer draws exactly the original's pixels,
 * so, like the tours (golden.js), the test compares with a reference:
 *
 *   (default)          tests/fixtures/golden/render-<variant>.json: a hash of every frame, recorded
 *                      from the game. On a mismatch the frames are written to the test's output folder.
 *   REFERENCE=original the frozen original (r128, with 2.5's refill fix) draws the same frames live,
 *                      and the game's must look the same: within LOOKS_THE_SAME, the difference
 *                      between r128's soft shadow filter and the current one (render/legacy-look.js).
 *   UPDATE_GOLDEN=1    record this run's hashes. Only for a change to what the game draws, on purpose.
 *
 * Pixel recordings depend on the machine (GPU, fonts, the Playwright Chromium); this is a local check.
 *
 * Rendering is made deterministic: Math.random is seeded (starfield, particles), with three.js's own
 * calls (object UUIDs, a different number in each release) on a stream of their own, so both pages
 * give the starfield the same numbers. requestAnimationFrame and performance.now are replaced so the
 * test steps frames itself, and the WebGL buffer is copied in the same task that drew it. HUD and
 * popup layers are hidden (they animate on real time). Each page reproduces its own frames exactly.
 */
test.describe.configure({ timeout: 120_000 });

const fixture = loadFixtures().find((f) => f.seed === 1000);
const CASE = fixture.cases.find((c) => c.id === 's1000-c6-m3-neumann');

/** How far the game's frames may be from the original's under REFERENCE=original, per frame. */
const LOOKS_THE_SAME = {
  maxChannel: 32,     // the largest difference of one channel of one pixel, of 255 (measured: 24)
  overEight: 0.0025,  // the share of pixels off by more than 8 in some channel (measured: under 0.11%)
  mean: 0.1,          // the mean of each pixel's largest channel difference (measured: under 0.055)
};

async function frames(page, url, { settings, goals }) {
  await useOfflineAssets(page);
  if (url.startsWith('/original/')) await patchOriginal(page, ORIGINAL_REFILL_FIX);
  await page.addInitScript(({ seed, settings, goals }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false, howToPlaySeen: true }));
    if (goals) localStorage.setItem('boxedIn_goals', JSON.stringify(goals));
    const mulberry32 = (s) => () => {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ours = mulberry32(12345), three = mulberry32(777);
    // Line 2 of the stack is the caller: three.min.js (the original's r128) or Vite's deps/three.js.
    Math.random = () => (/three(\.min)?\.js/.test(new Error().stack.split('\n')[2] ?? '') ? three() : ours());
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
  }, { seed: fixture.seed, settings: { ...CASE.settings, ...settings }, goals });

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

/** How far apart two frames are, by LOOKS_THE_SAME's measures (decoded in the page). */
function difference([a, b]) {
  const load = (src) => new Promise((resolve) => { const im = new Image(); im.onload = () => resolve(im); im.src = src; });
  const pixels = (im) => {
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const g = c.getContext('2d');
    g.drawImage(im, 0, 0);
    return g.getImageData(0, 0, im.width, im.height).data;
  };
  return Promise.all([load(a), load(b)]).then(([ia, ib]) => {
    if (ia.width !== ib.width || ia.height !== ib.height) return { size: [ia.width, ia.height, ib.width, ib.height] };
    const [pa, pb] = [pixels(ia), pixels(ib)];
    let maxChannel = 0, over = 0, sum = 0;
    for (let p = 0; p < pa.length; p += 4) {
      let d = 0;
      for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(pa[p + k] - pb[p + k]));
      maxChannel = Math.max(maxChannel, d); sum += d; if (d > 8) over++;
    }
    const n = pa.length / 4;
    return { maxChannel, overEight: over / n, mean: sum / n };
  });
}

const hash = (png) => createHash('sha256').update(png).digest('hex').slice(0, 16);
const LEVEL_20 = { shapes: {}, stats: { lifetimeScore: 60_000 } }; // level 20: every reward unlocked

const VARIANTS = [
  { name: 'defaults', file: 'render-defaults', settings: {} },
  { name: 'spinning cubes, numbers, high particles, no flash, no stars', file: 'render-flair',
    settings: { flairSpinningCubes: true, usingNumbers: true, flairParticleDensity: 'high', flairMatchFlash: false, flairStarfield: false } },
  // 2.8's rewards are the game's alone. Glass cubes are transparent, so they show the drawing order (2.10).
  { name: 'Glass cubes, Ember starfield', file: 'render-glass', gameOnly: true,
    settings: { cubeStyle: 'glass', starfieldStyle: 'ember' }, goals: LEVEL_20 },
];

for (const variant of VARIANTS) {
  test(`draws the recorded frames: ${variant.name}`, async ({ browser }, testInfo) => {
    if (againstOriginal()) {
      test.skip(!!variant.gameOnly, 'the original has no rewards');
      const [a, b] = [await browser.newPage(), await browser.newPage()];
      const [original, ours] = await Promise.all([frames(a, '/original/boxed-in.html', variant), frames(b, '/index.html', variant)]);
      const far = [];
      for (const [i, [label, png]] of original.entries()) {
        const d = await b.evaluate(difference, [png, ours[i][1]]);
        if (!d.size && Object.entries(LOOKS_THE_SAME).every(([k, limit]) => d[k] <= limit)) continue;
        far.push([label, d]);
        for (const [who, frame] of [['original', png], ['game', ours[i][1]]]) {
          writeFileSync(testInfo.outputPath(`${String(i).padStart(2, '0')} ${label} ${who}.png`), Buffer.from(frame.split(',')[1], 'base64'));
        }
      }
      expect(far, `frames that do not look like the original's (both are in ${testInfo.outputDir})`).toEqual([]);
      return;
    }
    const ours = await frames(await browser.newPage(), '/index.html', variant);
    const run = { steps: ours.map(([label, png]) => [label, hash(png)]) };
    const recorded = await reference(variant.file, run, () => { throw new Error('not used'); });
    const differing = run.steps.filter(([, h], i) => h !== recorded.steps[i]?.[1]).map(([label]) => label);
    if (differing.length) {
      ours.forEach(([label, png], i) => writeFileSync(testInfo.outputPath(`${String(i).padStart(2, '0')} ${label}.png`),
        Buffer.from(png.split(',')[1], 'base64')));
    }
    expect(differing, `frames that differ from ${variant.file}.json (this run's are in ${testInfo.outputDir})`).toEqual([]);
    expect(run.steps.map(([label]) => label)).toEqual(recorded.steps.map(([label]) => label));
    expect(new Set(run.steps.map(([, h]) => h)).size, 'frames actually change').toBe(run.steps.length);
  });
}
