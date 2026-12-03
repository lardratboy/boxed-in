/**
 * Drives a Boxed In page headlessly through the `window.__boxedIn` test hook.
 * Used by the fixture capture script (scripts/capture-fixtures.js) and the parity test.
 *
 * Hook contract (src/dev/test-hook.js exposes exactly this in dev builds):
 *   snapshotBoard(): (string|null)[]   75 color keys: left, right, floor; each a-major then b
 *   rngState(): number                 gameRng.getState()
 *   score(): number
 *   comboLevel(): number
 *   isProcessing(): boolean
 *   setGameSpeed(n: number): void
 *   setUserInteracted(v: boolean): void
 *   progress(): object                 goalsManager.data (shapes + stats)
 *   families(): object                 the shape families, all time (game only, since 2.4; the original has none)
 *   cubeScreenPos(ref: CubeRef): {x, y} where the live cube at ref is on screen, in CSS px
 *   selected(): CubeRef|null           the selected cube
 *   cubes(): (CubeRef & {colorKey})[]  the cubes on the board (not matched or dying), in the game's own order
 *   canSwap(a: CubeRef, b: CubeRef): boolean    whether the current swap mode allows swapping a and b
 *   wouldMatch(a: CubeRef, b: CubeRef): boolean whether swapping a and b would make a match (board left as it was)
 *   swap(move: Move): void             finds both cubes by grid coords, calls trySwap
 *
 * The frozen original has no hook, so installOriginalHook() builds one from its globals
 * (top-level `let`/`function` names of a classic script are reachable from page.evaluate).
 *
 * @typedef {{ plane: 'left'|'right'|'floor', gx: number, gy: number, gz: number }} CubeRef
 * @typedef {{ c1: CubeRef, c2: CubeRef }} Move
 * @typedef {{ colorCount: number, minMatchSize: number, swapMode: 'neumann'|'moore'|'free' }} GameSettings
 */
import { fileURLToPath } from 'node:url';
import { encodeBoard } from '../fixtures/fixtures.js';

const THREE_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
// Byte-identical to the CDN file (sha256 9274bbce…c1ce2, checked in step 1.1).
const THREE_LOCAL = fileURLToPath(new URL('../../node_modules/three/build/three.min.js', import.meta.url));


/**
 * Run with no network: three.js from node_modules, fonts and analytics blocked.
 * Fonts only affect the letters drawn on cube textures, never game logic.
 */
export async function useOfflineAssets(page) {
  await page.route(THREE_CDN, (r) => r.fulfill({ path: THREE_LOCAL, contentType: 'application/javascript' }));
  await page.route(/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.counter\.dev)\//, (r) => r.abort());
}

/**
 * Must run before page.goto(): fixes the seed (the game seeds its RNG from Date.now())
 * and writes settings to the same localStorage key the game reads at startup.
 * @param {{ seed: number, settings: GameSettings }} opts
 */
export async function prepareGame(page, { seed, settings }) {
  await page.addInitScript(({ seed, settings }) => {
    Date.now = () => seed;
    localStorage.clear();
    localStorage.setItem('boxedIn_settings', JSON.stringify({ ...settings, soundEnabled: false }));
  }, { seed, settings });
}

/** Build the hook from the original's globals. No-op if the page already provides one. */
export async function installOriginalHook(page) {
  await page.evaluate(() => {
    /* global logicalCubes, snapshotBoard, gameRng, score, comboLevel, isProcessing,
              gameSpeed, hasUserInteracted, goalsManager, trySwap, camera, THREE, selectedCube,
              swapMode, canSwapMoore, canSwapVonNeumann, findMatches */
    if (window.__boxedIn) return;
    const find = (r) => logicalCubes.find((c) => c.plane === r.plane && c.gridX === r.gx
      && c.gridY === r.gy && c.gridZ === r.gz && !c.isDying && c.matchPhase === 0);
    window.__boxedIn = {
      snapshotBoard: () => snapshotBoard(),
      rngState: () => gameRng.getState(),
      score: () => score,
      comboLevel: () => comboLevel,
      isProcessing: () => isProcessing,
      // eslint-disable-next-line no-global-assign
      setGameSpeed: (v) => { gameSpeed = v; },
      setUserInteracted: (v) => { hasUserInteracted = v; },
      progress: () => JSON.parse(JSON.stringify(goalsManager.data)),
          selected: () => (selectedCube ? { plane: selectedCube.plane, gx: selectedCube.gridX, gy: selectedCube.gridY, gz: selectedCube.gridZ } : null),
      cubeScreenPos(ref) {
        const c = find(ref);
        if (!c) throw new Error(`cubeScreenPos: cube not found ${JSON.stringify(ref)}`);
        const p = new THREE.Vector3(c.position.x, c.position.y, c.position.z).project(camera);
        return { x: (p.x + 1) / 2 * window.innerWidth, y: (-p.y + 1) / 2 * window.innerHeight };
      },
      cubes: () => logicalCubes.filter((c) => !c.isDying && c.matchPhase === 0)
        .map((c) => ({ plane: c.plane, gx: c.gridX, gy: c.gridY, gz: c.gridZ, colorKey: c.colorKey })),
      canSwap: (a, b) => (swapMode === 'free' ? true
        : swapMode === 'moore' ? canSwapMoore(find(a), find(b)) : canSwapVonNeumann(find(a), find(b))),
      wouldMatch(a, b) {
        const c1 = find(a), c2 = find(b);
        [c1.colorKey, c2.colorKey] = [c2.colorKey, c1.colorKey];
        const found = findMatches().length > 0;
        [c1.colorKey, c2.colorKey] = [c2.colorKey, c1.colorKey];
        return found;
      },
      swap(move) {
        const a = find(move.c1), b = find(move.c2);
        if (!a || !b) throw new Error(`swap: cube not found ${JSON.stringify(move)}`);
        trySwap(a, b);
      },
    };
  });
}

/**
 * Load the page and get it ready for scripted moves.
 * Waits out the original's one-shot processMatches() at +800 ms so it can't interleave,
 * then sets gameSpeed 0 (every gameplay timer fires in scheduling order, which for this
 * game equals delay order, so outcomes match normal speed) and marks the user as
 * interacted so scoring and stats run as in real play.
 */
export async function loadGame(page, url) {
  await page.goto(url);
  await installOriginalHook(page);
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    window.__boxedIn.setGameSpeed(0);
    window.__boxedIn.setUserInteracted(true);
  });
}

/** Board, score, RNG state and combo level, in fixture form. */
export async function readState(page) {
  const s = await page.evaluate(() => ({
    snapshot: window.__boxedIn.snapshotBoard(),
    score: window.__boxedIn.score(),
    rngState: window.__boxedIn.rngState(),
    comboLevel: window.__boxedIn.comboLevel(),
  }));
  return { board: encodeBoard(s.snapshot), score: s.score, rngState: s.rngState, comboLevel: s.comboLevel };
}

/**
 * Shape (award) counts and stats, without timestamps (those come from the real clock), and
 * the shape families where the page has them.
 */
export async function readProgress(page) {
  const p = await page.evaluate(() => ({ ...window.__boxedIn.progress(), families: window.__boxedIn.families?.() }));
  const shapes = Object.fromEntries(Object.entries(p.shapes).map(([k, v]) => [k, v.count]));
  return p.families ? { shapes, stats: p.stats, families: p.families } : { shapes, stats: p.stats };
}

/** Make a move and wait for its whole chain (matches, gravity, refills) to resolve. */
export async function playMove(page, move) {
  await page.evaluate((m) => window.__boxedIn.swap(m), move);
  await page.waitForFunction(() => !window.__boxedIn.isProcessing(), null, { polling: 5 });
}

/** One case per combination of seed and settings. */
export const SEEDS = [1000, 1733140800000, 4242424242];
export const SETTINGS_MATRIX = [5, 6, 8].flatMap((colorCount) =>
  [3, 4, 5].flatMap((minMatchSize) =>
    ['neumann', 'moore', 'free'].map((swapMode) => ({ colorCount, minMatchSize, swapMode }))));

/** @param {number} seed @param {GameSettings} s */
export const caseId = (seed, s) => `s${seed}-c${s.colorCount}-m${s.minMatchSize}-${s.swapMode}`;
