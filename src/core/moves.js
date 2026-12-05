/**
 * Stuck boards (2.15). A board is stuck when no legal swap, under the swap mode in play, makes
 * a match. Swaps that match nothing are still allowed, but a stuck board leaves the player with
 * nothing to find, so the game reshuffles it: the cubes move to other cells, keeping their colors,
 * until no group of minMatchSize or more is left standing and at least one swap makes a match.
 *
 * Pure: boards are given as colors per cell, in Snapshot order (left (y, z), right (y, x),
 * floor (x, z)), and the RNG is passed in. The fixed cell order (never the board's array order,
 * which differs between live play and a replay) keeps reshuffles the same in a replay.
 *
 * @typedef {'left'|'right'|'floor'} Plane
 * @typedef {'neumann'|'moore'|'free'} SwapMode
 * @typedef {{ plane: Plane, gridX: number, gridY: number, gridZ: number }} Cell
 */
import { GRID_SIZE, RESHUFFLE_TRIES } from '../config.js';
import { areNeighbors, canSwap } from './adjacency.js';
import { shuffle } from './rng.js';

/** @type {Cell[]} every cell of the board, in Snapshot order */
export const CELLS = [];
for (let a = 0; a < GRID_SIZE; a++) for (let b = 0; b < GRID_SIZE; b++) CELLS.push({ plane: 'left', gridX: -1, gridY: a, gridZ: b });
for (let a = 0; a < GRID_SIZE; a++) for (let b = 0; b < GRID_SIZE; b++) CELLS.push({ plane: 'right', gridX: b, gridY: a, gridZ: -1 });
for (let a = 0; a < GRID_SIZE; a++) for (let b = 0; b < GRID_SIZE; b++) CELLS.push({ plane: 'floor', gridX: a, gridY: -1, gridZ: b });

/** Each cell's 4-neighbors for matching (including across edges), as CELLS indexes. */
const NEIGHBORS = CELLS.map(a => CELLS.flatMap((b, j) => (a !== b && areNeighbors(a, b) ? [j] : [])));

/** @type {Map<SwapMode, [number, number][]>} the legal swaps of each mode, as CELLS index pairs */
const swapPairs = new Map();
/** @param {SwapMode} mode */
function legalSwaps(mode) {
    if (!swapPairs.has(mode)) {
        const pairs = [];
        for (let i = 0; i < CELLS.length; i++) {
            for (let j = i + 1; j < CELLS.length; j++) if (canSwap(mode, CELLS[i], CELLS[j])) pairs.push([i, j]);
        }
        swapPairs.set(mode, pairs);
    }
    return swapPairs.get(mode);
}

/**
 * The size of the same-colored group around cell `start`, counting up to `limit` at most.
 * Empty cells (null) belong to no group.
 * @param {(string|null)[]} colors @param {number} start @param {number} limit
 */
function groupSize(colors, start, limit) {
    const color = colors[start];
    if (!color) return 0;
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length && seen.size < limit) {
        for (const n of NEIGHBORS[queue.shift()]) {
            if (!seen.has(n) && colors[n] === color) { seen.add(n); queue.push(n); }
        }
    }
    return Math.min(seen.size, limit);
}

/**
 * Is any group of minMatchSize or more same-colored cells on the board?
 * @param {(string|null)[]} colors @param {number} minMatchSize
 */
export function hasMatch(colors, minMatchSize) {
    return colors.some((_, i) => groupSize(colors, i, minMatchSize) >= minMatchSize);
}

/**
 * Does some legal swap of two different colors make a match? A board that already has a match
 * is never stuck, so this is also true then.
 * @param {(string|null)[]} colors @param {number} minMatchSize @param {SwapMode} swapMode
 */
export function hasMatchingSwap(colors, minMatchSize, swapMode) {
    if (hasMatch(colors, minMatchSize)) return true;
    const c = [...colors];
    for (const [i, j] of legalSwaps(swapMode)) {
        if (!c[i] || !c[j] || c[i] === c[j]) continue;
        [c[i], c[j]] = [c[j], c[i]];
        const matches = groupSize(c, i, minMatchSize) >= minMatchSize || groupSize(c, j, minMatchSize) >= minMatchSize;
        [c[i], c[j]] = [c[j], c[i]];
        if (matches) return true;
    }
    return false;
}

/**
 * One deal: shuffle the occupied cells (a Fisher-Yates shuffle, occupied - 1 calls to `random`),
 * then fill the cells in order, each with the first cube left in the shuffled list whose color
 * makes no group of minMatchSize with the cells already filled (the first one left, if every
 * color would). Empty cells stay empty.
 * @param {(string|null)[]} colors @param {number} minMatchSize @param {() => number} random
 * @returns {number[]} for each cell, the cell its cube comes from (-1 for an empty cell)
 */
function deal(colors, minMatchSize, random) {
    const pool = shuffle(colors.flatMap((color, i) => (color ? [i] : [])), random);
    const placed = colors.map(() => null);
    return colors.map((color, cell) => {
        if (!color) return -1;
        let pick = pool.findIndex(from => {
            placed[cell] = colors[from];
            return groupSize(placed, cell, minMatchSize) < minMatchSize;
        });
        if (pick === -1) pick = 0;
        const [from] = pool.splice(pick, 1);
        placed[cell] = colors[from];
        return from;
    });
}

/**
 * Reshuffle a stuck board: deal again, up to RESHUFFLE_TRIES times, until the deal has no match
 * and some legal swap makes one (the last deal is kept if none does).
 * @param {(string|null)[]} colors @param {number} minMatchSize @param {SwapMode} swapMode
 * @param {() => number} random
 * @returns {number[]} for each cell, the cell its cube comes from (-1 for an empty cell)
 */
export function reshuffle(colors, minMatchSize, swapMode, random) {
    let from = [];
    for (let attempt = 0; attempt < RESHUFFLE_TRIES; attempt++) {
        from = deal(colors, minMatchSize, random);
        const dealt = from.map(i => (i === -1 ? null : colors[i]));
        if (!hasMatch(dealt, minMatchSize) && hasMatchingSwap(dealt, minMatchSize, swapMode)) break;
    }
    return from;
}
