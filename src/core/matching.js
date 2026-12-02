/**
 * Match detection and refill color choice. Pure: the board's cubes, the rules and the
 * RNG are passed in. Bodies are the original functions with globals made parameters.
 *
 * "Live" cubes are those with matchPhase 0 and not dying; only they can match.
 *
 * @typedef {import('./cube.js').LogicalCube} LogicalCube
 * @typedef {'left'|'right'|'floor'} Plane
 */
import { GRID_SIZE, SMART_COLOR_ODDS } from '../config.js';
import { areNeighbors, isAdjacentToPosition } from './adjacency.js';
import { shuffle } from './rng.js';

/**
 * Groups of live, same-colored, 4-connected cubes with at least `minMatchSize` members,
 * found by breadth-first search in array order.
 * @param {LogicalCube[]} cubes @param {number} minMatchSize
 * @returns {LogicalCube[][]}
 */
export function findMatches(cubes, minMatchSize) {
    const active = cubes.filter(c => !c.isDying && c.matchPhase === 0);
    const visited = new Set();
    const groups = [];

    active.forEach(start => {
        if (visited.has(start)) return;
        const group = [start];
        const queue = [start];
        visited.add(start);

        while (queue.length) {
            const curr = queue.shift();
            active.forEach(n => {
                if (!visited.has(n) && n.colorKey === curr.colorKey && areNeighbors(curr, n)) {
                    visited.add(n); group.push(n); queue.push(n);
                }
            });
        }
        if (group.length >= minMatchSize) groups.push(group);
    });
    return groups;
}

/**
 * Count full rows and columns, on any face, made entirely of cubes being cleared
 * (matchPhase > 0 or dying). A face can contribute up to 10.
 * @param {LogicalCube[]} cubes @returns {number}
 */
export function detectLineClears(cubes) {
    let lineClears = 0;
    const dying = cubes.filter(c => c.isDying || c.matchPhase > 0);
    if (dying.length < GRID_SIZE) return 0;

    const checkLine = (plane, fixedKey, fixedVal, varKey) => {
        const inLine = dying.filter(c => c.plane === plane && c[fixedKey] === fixedVal);
        if (inLine.length < GRID_SIZE) return false;
        const positions = new Set(inLine.map(c => c[varKey]));
        for (let i = 0; i < GRID_SIZE; i++) if (!positions.has(i)) return false;
        return true;
    };

    for (let y = 0; y < GRID_SIZE; y++) { if (checkLine('left', 'gridY', y, 'gridZ')) lineClears++; }
    for (let z = 0; z < GRID_SIZE; z++) { if (checkLine('left', 'gridZ', z, 'gridY')) lineClears++; }
    for (let y = 0; y < GRID_SIZE; y++) { if (checkLine('right', 'gridY', y, 'gridX')) lineClears++; }
    for (let x = 0; x < GRID_SIZE; x++) { if (checkLine('right', 'gridX', x, 'gridY')) lineClears++; }
    for (let x = 0; x < GRID_SIZE; x++) { if (checkLine('floor', 'gridX', x, 'gridZ')) lineClears++; }
    for (let z = 0; z < GRID_SIZE; z++) { if (checkLine('floor', 'gridZ', z, 'gridX')) lineClears++; }
    return lineClears;
}

/**
 * Would a cube of `colorKey` at (plane, gridX, gridY, gridZ) have at least
 * minMatchSize - 1 direct same-colored live neighbors? A heuristic: it counts direct
 * neighbors only, not the size of the group they belong to.
 * @param {LogicalCube[]} cubes @param {number} minMatchSize
 * @param {Plane} plane @param {number} gridX @param {number} gridY @param {number} gridZ @param {string} colorKey
 * @returns {boolean}
 */
export function wouldCreateMatch(cubes, minMatchSize, plane, gridX, gridY, gridZ, colorKey) {
    const active = cubes.filter(c => !c.isDying && c.matchPhase === 0);
    let neighbors = 0;
    const required = minMatchSize - 1;
    for (const c of active) {
        if (c.colorKey !== colorKey) continue;
        if (isAdjacentToPosition(c, plane, gridX, gridY, gridZ)) {
            neighbors++;
            if (neighbors >= required) return true;
        }
    }
    return false;
}

/**
 * Choose a refill color for (plane, gx, gy, gz). Shuffles the colors (colorKeys.length - 1
 * random calls), then draws once more: with probability SMART_COLOR_ODDS, takes the first
 * shuffled color that would not make an immediate match; otherwise (or if every color
 * would) the first shuffled color.
 * @param {LogicalCube[]} cubes @param {string[]} colorKeys @param {number} minMatchSize
 * @param {() => number} random
 * @param {Plane} plane @param {number} gx @param {number} gy @param {number} gz
 * @returns {string}
 */
export function pickSmartColor(cubes, colorKeys, minMatchSize, random, plane, gx, gy, gz) {
    const shuffled = shuffle(colorKeys, random);
    if (random() < SMART_COLOR_ODDS) {
        for (const c of shuffled) if (!wouldCreateMatch(cubes, minMatchSize, plane, gx, gy, gz, c)) return c;
    }
    return shuffled[0];
}
