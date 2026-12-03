import { test, expect } from '@playwright/test';
import { loadFixtures } from '../fixtures/fixtures.js';
import { installOriginalHook, useOfflineAssets } from './driver.js';
import { reference } from './golden.js';

/**
 * UI parity: drive the game through a tour with real mouse, touch and keyboard input, and
 * require the same UI after every step as the reference (tests/e2e/golden.js: the recording
 * tests/fixtures/golden/ui-tour.json, or the frozen original with REFERENCE=original):
 *   - text, classes and display of the HUD, every settings button and every overlay
 *   - the Collection (its cards, summary and controls since 2.4), Colors, Sounds and debug-bar contents
 *   - localStorage (timestamps dropped) and the game state (board, score, RNG, combo)
 *   - every popup (blocks, bonus, chain flash) created during the step, in order
 * Toast texts and sound notes run on real-time timers, so they are compared once, for
 * the whole tour (toasts in order, notes as a multiset).
 *
 * Every run gets the same seed, the same seeded Math.random and the same settings.
 * Moves run at gameSpeed 0; each step then waits out the UI's own real-time animations.
 */
test.use({ hasTouch: true, launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });
test.describe.configure({ timeout: 240_000 });

const fixture = loadFixtures().find((f) => f.seed === 1000);
const CASE = fixture.cases.find((c) => c.id === 's1000-c6-m3-neumann');
const cell = (plane, gx, gy, gz) => ({ plane, gx, gy, gz });

function collect() {
  // The board in the fixtures' letter code (tests/fixtures/fixtures.js), one letter a cell.
  const CODES = { red: 'A', green: 'B', blue: 'C', yellow: 'D', magenta: 'E', orange: 'F', gray: 'G', cyan: 'H' };
  const read = (e) => (e ? [e.textContent, e.className, e.style.display, e.style.color] : null);
  const ids = ['score', 'blocks-counter', 'combo-display', 'combo-teaser', 'menu-button', 'settings-overlay',
    'goals-overlay', 'colors-overlay', 'effects-overlay', 'sounds-overlay', 'reset-confirm', 'debug-bar',
    'replay-bar', 'replay-label', 'toggle-symbols', 'toggle-swap-mode', 'toggle-match-mode', 'toggle-colors',
    'toggle-flair', 'toggle-sound', 'toggle-game-speed', 'toggle-spinning', 'toggle-particles', 'toggle-popups',
    'toggle-starfield', 'toggle-match-flash'];
  const storage = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    let v = JSON.parse(localStorage.getItem(k));
    if (k === 'boxedIn_goals') {
      delete v.firstPlayed; delete v.lastPlayed;
      for (const s of Object.values(v.shapes)) s.firstDate = !!s.firstDate;
    }
    storage[k] = v;
  }
  const h = window.__boxedIn;
  return {
    elements: Object.fromEntries(ids.map((id) => [id, read(document.getElementById(id))])),
    multiplier: read(document.querySelector('#combo-display .combo-multiplier')),
    panels: Object.fromEntries(['goals-list', 'goals-stats', 'colors-list', 'sounds-list']
      .map((id) => [id, document.getElementById(id).innerHTML])),
    sort: [...document.querySelectorAll('#goals-sort .sort-btn.active')].map((b) => b.dataset.sort),
    ...(document.getElementById('goals-summary') && {
      collection: {
        summary: document.getElementById('goals-summary').textContent,
        scope: [...document.querySelectorAll('#goals-scope .sort-btn.active')].map((b) => b.dataset.scope),
        size: document.getElementById('goals-size').value,
      },
    }),
    storage,
    game: { board: h.snapshotBoard().map((k) => (k ? CODES[k] : '.')).join(''), score: h.score(), rng: h.rngState(), combo: h.comboLevel(), selected: h.selected() },
    popups: window.__ui.popups.splice(0),
  };
}

async function tour(page, url) {
  await useOfflineAssets(page);
  await page.addInitScript(({ seed, settings }) => {
    // The game seeds itself from Date.now(), so the clock only moves when the test says so: one second per
    // step, the same on both pages. That also lets the 500 ms touch-to-mouse guard expire between steps.
    let now = seed;
    window.__advanceClock = (ms) => { now += ms; };
    Date.now = () => now;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: true, howToPlaySeen: true }));
    let s = 777; // mulberry32
    Math.random = () => {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ui = (window.__ui = { popups: [], toasts: [], notes: [] });
    const make = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const o = make.call(this);
      const f = o.frequency.setValueAtTime.bind(o.frequency);
      o.frequency.setValueAtTime = (v, t) => { ui.notes.push(Math.round(v)); return f(v, t); };
      return o;
    };
    new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && /bonus-message|chain-score-flash|blocks-popup/.test(n.className)) ui.popups.push(`${n.className}: ${n.textContent}`);
        }
        const toast = m.target.closest?.('#goal-toast .toast-text') ?? m.target.parentElement?.closest('#goal-toast .toast-text');
        if (toast && m.type === 'childList' && m.addedNodes.length) ui.toasts.push(toast.textContent);
      }
    }).observe(document, { childList: true, subtree: true });
  }, { seed: fixture.seed, settings: CASE.settings });

  await page.goto(url);
  await installOriginalHook(page);
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__boxedIn.setGameSpeed(0));

  const steps = [];
  const snap = async (label, wait = 300) => {
    await page.waitForTimeout(wait);
    steps.push([label, await page.evaluate(collect)]);
    await page.evaluate(() => window.__advanceClock(1000));
  };
  const at = (ref) => page.evaluate((r) => window.__boxedIn.cubeScreenPos(r), ref);
  const clickCube = async (ref, opts) => { const p = await at(ref); await page.mouse.click(p.x, p.y, opts); };
  const settled = () => page.waitForFunction(() => !window.__boxedIn.isProcessing(), null, { polling: 10 });
  const click = (sel) => page.click(sel);

  await snap('load');

  // Board input: real clicks on cubes (select, then swap), across fixture moves.
  for (const [i, { move }] of CASE.steps.slice(0, 6).entries()) {
    await clickCube(move.c1);
    await snap(`move ${i + 1}: select`);
    await clickCube(move.c2);
    await settled();
    await snap(`move ${i + 1}: swapped`, 1800);
  }
  // Replay from the menu and from the keyboard (the replay bar itself is step 1.11). This comes before
  // the Settings panel, because changing the color count starts a new game with an empty move log.
  await click('#menu-button'); await click('#settings-replay-btn'); await snap('replay from menu', 700);
  for (const key of ['ArrowLeft', 'Home', 'End']) { await page.keyboard.press(key); await snap(`replay ${key}`); }
  await page.keyboard.press('Escape'); await snap('replay escape');
  await page.keyboard.press('r'); await snap('replay r');
  await page.keyboard.press('R'); await snap('replay R again exits');

  const corner = cell('left', -1, 0, 0);
  await clickCube(corner); await snap('select corner');
  await clickCube(corner); await snap('click it again: deselect');
  await clickCube(corner); await page.mouse.click(8, 400); await snap('click off the board: deselect');
  await clickCube(corner); await clickCube(cell('floor', 4, -1, 4)); await snap('illegal swap: buzz');
  await clickCube(corner, { button: 'right' }); await snap('right-click selects');
  await clickCube(corner, { button: 'right' }); await snap('right-click again deselects');
  const tap = await at(cell('right', 2, 2, -1));
  await page.touchscreen.tap(tap.x, tap.y); await snap('tap selects', 700);
  await page.touchscreen.tap(tap.x, tap.y); await snap('tap again deselects', 700);

  // Debug bar.
  await page.keyboard.press('d');
  const hover = await at(cell('floor', 2, -1, 3));
  await page.mouse.move(hover.x, hover.y); await snap('debug: hover a cube');
  await page.mouse.move(5, 5); await snap('debug: hover nothing');
  await page.keyboard.press('D'); await snap('debug off');

  // Settings panel: every toggle through all its values.
  await click('#menu-button'); await snap('menu open');
  for (const [id, n] of [['toggle-symbols', 2], ['toggle-swap-mode', 3], ['toggle-match-mode', 3], ['toggle-colors', 4], ['toggle-flair', 2], ['toggle-sound', 2]]) {
    for (let i = 0; i < n; i++) { await click(`#${id}`); await snap(`${id} #${i + 1}`); }
  }

  // Colors panel.
  await click('#settings-colors-btn'); await snap('colors open');
  await page.locator('#colors-list input').first().evaluate((el) => { el.value = '#123456'; el.dispatchEvent(new Event('change')); });
  await click('#colors-apply'); await snap('colors applied');
  await click('#settings-colors-btn'); await click('#colors-reset'); await snap('colors reset');
  await click('#colors-close'); await snap('colors closed');

  // Effects panel.
  await click('#settings-effects-btn'); await snap('effects open', 500);
  for (const [id, n] of [['toggle-game-speed', 3], ['toggle-spinning', 2], ['toggle-particles', 3], ['toggle-popups', 2], ['toggle-starfield', 2], ['toggle-match-flash', 2]]) {
    for (let i = 0; i < n; i++) { await click(`#${id}`); await snap(`${id} #${i + 1}`); }
  }
  await click('#toggle-popups'); await click('#toggle-particles'); await click('#effects-reset'); await snap('effects reset');
  await page.locator('#effects-overlay').dispatchEvent('click'); await snap('effects closed by backdrop');

  // Sounds panel.
  await click('#settings-sounds-btn'); await snap('sounds open', 500);
  await page.locator('.sound-preview[data-sound="match"]').click(); await snap('preview match');
  await page.locator('.sound-toggle[data-sound="swap"]').click(); await snap('swap sound off');
  await click('#sounds-all-off'); await snap('all off');
  await click('#sounds-all-on'); await snap('all on');
  await click('#sounds-close'); await snap('sounds closed');

  // Collection panel, sorts, reset dialog.
  await click('#settings-goals-btn'); await snap('collection open');
  for (const sort of ['newest', 'completion', 'completion', 'count']) { await click(`#goals-sort [data-sort="${sort}"]`); await snap(`sort ${sort}`); }
  await click('#goals-scope [data-scope="session"]'); await snap('scope session');
  await page.selectOption('#goals-size', '4'); await snap('size 4');
  await page.selectOption('#goals-size', 'corner'); await snap('size corner');
  await page.selectOption('#goals-size', 'all'); await click('#goals-scope [data-scope="all"]'); await snap('scope all');
  await click('#reset-btn'); await snap('reset asks');
  await click('#reset-cancel'); await snap('reset cancelled');
  await click('#reset-btn'); await click('#reset-confirm-btn'); await snap('progress reset', 1800);
  await click('#goals-close'); await snap('collection closed');

  // Play on after all that (Effects reset restored normal speed).
  await page.evaluate(() => window.__boxedIn.setGameSpeed(0));
  const live = await page.evaluate(() => window.__boxedIn.snapshotBoard());
  steps.push(['board after tour', live.join(',')]);

  await page.waitForTimeout(3500); // let queued toasts finish
  const timed = await page.evaluate(() => ({ toasts: window.__ui.toasts, notes: [...window.__ui.notes].sort((a, b) => a - b) }));
  return { steps, timed };
}

test('the UI behaves exactly like the reference', async ({ browser }) => {
  // One page at a time, each in its own context: two live games side by side race each other
  // for frames, and the turn flow's timing then differs between them.
  const errors = [];
  const run = async (url) => {
    const context = await browser.newContext({ hasTouch: true });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
    const result = await tour(page, url);
    await context.close();
    return result;
  };
  const ours = await run('/index.html');
  const expected = await reference('ui-tour', ours, () => run('/original/boxed-in.html'), { share: ['goals-list', 'goals-stats', 'colors-list', 'sounds-list', 'storage'], delta: ['elements'] });

  expect(ours.steps.map(([label]) => label)).toEqual(expected.steps.map(([label]) => label));
  for (const [i, [label, want]] of expected.steps.entries()) expect(ours.steps[i][1], label).toEqual(want);
  expect(ours.timed.toasts).toEqual(expected.timed.toasts);
  expect(ours.timed.notes).toEqual(expected.timed.notes);
  expect(errors).toEqual([]);

  // The tour really exercised things.
  const popups = expected.steps.flatMap(([, s]) => s.popups ?? []);
  expect(popups.some((p) => p.startsWith('bonus-message'))).toBe(true);
  expect(expected.timed.toasts.length).toBeGreaterThan(0);
  const step = (label) => expected.steps.find(([l]) => l === label)[1];
  expect(step('replay Home').game.board).not.toEqual(step('replay End').game.board);
  expect(step('right-click selects').game.selected).not.toBeNull();
  expect(step('tap selects').game.selected).not.toBeNull();
  expect(expected.timed.notes.length).toBeGreaterThan(50);
});
