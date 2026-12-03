/**
 * The globals the original's turn flow (selectCubeLogic, trySwap, processMatches,
 * saveLifetimeScore) reads and writes, as one scope object for loadOriginalFunctions().
 * The Board class (proven equal to the original's board functions in 1.5) stands in for the
 * board, timers go to a manual clock, and every DOM effect, sound and HUD call is logged.
 * Callers add what else their functions need (the replay functions or stubs for them).
 */
import { GRID_SIZE } from '../../src/config.js';
import { canSwapMoore, canSwapVonNeumann } from '../../src/core/adjacency.js';
import { DEFAULT_COLOR_MAP } from '../../src/persistence/colors.js';

export const TURN_FUNCTIONS = ['selectCubeLogic', 'trySwap', 'processMatches', 'saveLifetimeScore'];

/**
 * Step 2.5's change to the original turn flow, as patches for loadOriginalFunctions: nothing
 * scores before the first click. 0.9 skipped Smart Move, Line Clear and Panel Clear then, but
 * still scored (and showed) Boxed In, Triple Threat and the chain score.
 * @type {[string, string][]}
 */
export const TURN_PATCHES = [
  ['            score += chainScore; animateScore(score);',
    '            if (hasUserInteracted) { score += chainScore; animateScore(score); }'],
  ['    if (cornerCleared) {', '    if (cornerCleared && hasUserInteracted) {'],
  ['    } else if (allPlanes.size === 3) {', '    } else if (allPlanes.size === 3 && hasUserInteracted) {'],
];

export const cubeRef = (c) => `${c.plane}:${c.gridX},${c.gridY},${c.gridZ}:${c.colorKey}`;
const v3 = (v) => [v.x, v.y, v.z];

/** An element that accepts everything the original's turn flow does to the DOM. */
export const fakeElement = () => {
  const el = { textContent: '', style: {}, classList: { add() {}, remove() {} }, getAnimations: () => [] };
  el.querySelector = () => el;
  return el;
};

/**
 * @param {{ board: import('../../src/core/board.js').Board, swapMode: string,
 *           clock: ReturnType<import('./manual-clock.js').manualClock>,
 *           log: (...entry: unknown[]) => void, progress: object,
 *           document?: { getElementById(id: string): object } }} deps
 */
export function originalTurnScope({ board, swapMode, clock, log, progress, document = { getElementById: () => fakeElement() } }) {
  return {
    score: 0, comboLevel: 0, comboCubesTotal: 0, isProcessing: false, hasUserInteracted: false,
    replayAnimating: false, gameSpeed: 1, selectedCube: null, lastSwappedCubes: { cube1: null, cube2: null },
    comboThrob: null, comboBaseScale: 1, swapMode, gridSize: GRID_SIZE, colorMap: DEFAULT_COLOR_MAP,
    get logicalCubes() { return board.cubes; },
    set logicalCubes(v) { board.cubes = v; },
    canSwapMoore, canSwapVonNeumann,
    findMatches: () => board.findMatches(),
    detectLineClears: () => board.detectLineClears(),
    updateRowArrays: () => board.updateRowArrays(),
    applyGravity: () => board.applyGravity(),
    setTimeout: (fn, ms) => clock.schedule(fn, ms),
    document,
    goalsManager: progress,
    soundManager: new Proxy({}, { get: (_, name) => (...args) => log('sound', name, ...args) }),
    particles: { explode: (pos, color) => log('fx', 'explode', v3(pos), color) },
    animateScore: (s) => log('score', s),
    showBonus: (text, type) => log('bonus', text, type),
    updateBlocksCounter: (n, total) => log('hud', 'blocks', n, total),
    throbComboDisplay: (level) => log('hud', 'throb', level),
    fadeOutBlocksCounter: () => log('hud', 'fade'),
    showChainScoreFlash: (...a) => log('hud', 'flash', ...a),
    resetComboDisplay: (...a) => log('hud', 'resetCombo', ...a),
  };
}
