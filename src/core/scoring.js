/**
 * Scoring rules: the chain score and the bonuses a round of matches can earn. Pure; the
 * turn flow (game/turn.js) applies the points. The rules are the original
 * processMatches's, in its order, including which ones need the player to have clicked.
 *
 * @typedef {import('./cube.js').LogicalCube} LogicalCube
 * @typedef {'boxedIn'|'tripleThreat'|'smartMove'|'lineClear'|'panelClear'} BonusType
 * @typedef {{ type: BonusType, points: number, count?: number, face?: string }} Bonus
 */
import { GRID_SIZE, SCORE } from '../config.js';
import { detectLineClears } from './matching.js';

export const BONUS_TYPES = Object.freeze(['boxedIn', 'tripleThreat', 'smartMove', 'lineClear', 'panelClear']);

const FACES = ['left', 'right', 'floor'];

/**
 * Score for a finished chain: every cube cleared in the turn times the number of rounds.
 * @param {number} cubesCleared @param {number} comboLevel
 */
export function chainPoints(cubesCleared, comboLevel) {
    return cubesCleared * comboLevel;
}

/**
 * Whether a cube is one of the three that meet at the corner (left y0 z0, right y0 x0,
 * floor x0 z0).
 * @param {LogicalCube} c
 */
export function isCornerCube(c) {
    return (c.gridX === -1 && c.gridY === 0 && c.gridZ === 0)
        || (c.gridX === 0 && c.gridY === -1 && c.gridZ === 0)
        || (c.gridX === 0 && c.gridY === 0 && c.gridZ === -1);
}

/**
 * Boxed In (all three corner cubes cleared in the round) outranks Triple Threat (the
 * round's matches touch all three faces); a round earns at most one of them.
 * @param {LogicalCube[]} matched  cubes highlighted this round
 * @returns {'boxedIn'|'tripleThreat'|null}
 */
export function cornerBonus(matched) {
    const cornerPlanes = new Set(matched.filter(isCornerCube).map(c => c.plane));
    if (cornerPlanes.size === 3) return 'boxedIn';
    const allPlanes = new Set(matched.map(c => c.plane));
    return allPlanes.size === 3 ? 'tripleThreat' : null;
}

/**
 * Faces whose every cube (all GRID_SIZE² of them) was matched this round.
 * @param {LogicalCube[]} cubes  all cubes on the board @param {LogicalCube[]} matched
 * @returns {string[]}
 */
export function clearedPanels(cubes, matched) {
    return FACES.filter(face => {
        const faceTotal = cubes.filter(c => c.plane === face).length;
        const faceMatched = matched.filter(c => c.plane === face).length;
        return faceMatched === faceTotal && faceTotal === GRID_SIZE * GRID_SIZE;
    });
}

/**
 * Every bonus one round earns, in the order the original awards them.
 *
 * Before the first click (`interacted` false) only the corner bonuses count: the
 * original gates Smart Move, Line Clear and Panel Clear on it but not Boxed In or Triple
 * Threat. Smart Move only applies to the first round of a turn, when both swapped
 * cubes are highlighted.
 *
 * @param {{ cubes: LogicalCube[], matched: LogicalCube[], comboLevel: number,
 *           swapped: { cube1: LogicalCube|null, cube2: LogicalCube|null }, interacted: boolean }} round
 *   cubes: the whole board, with this round's matches already highlighted (matchPhase 1)
 * @returns {Bonus[]}
 */
export function roundBonuses({ cubes, matched, comboLevel, swapped, interacted }) {
    /** @type {Bonus[]} */
    const bonuses = [];

    const corner = cornerBonus(matched);
    if (corner) bonuses.push({ type: corner, points: SCORE[corner] });

    if (comboLevel === 1 && swapped.cube1 && swapped.cube2 && interacted
        && swapped.cube1.matchPhase > 0 && swapped.cube2.matchPhase > 0) {
        bonuses.push({ type: 'smartMove', points: SCORE.smartMove });
    }

    if (!interacted) return bonuses;

    const lineClears = detectLineClears(cubes);
    if (lineClears > 0) bonuses.push({ type: 'lineClear', points: lineClears * SCORE.perLineClear, count: lineClears });

    for (const face of clearedPanels(cubes, matched)) {
        bonuses.push({ type: 'panelClear', points: SCORE.panelClear, face });
    }
    return bonuses;
}
