/**
 * Shape families for the Collection: every matched group belongs to one. Pure.
 *
 * A group on one wall is a flat shape (core/polyomino.js). A group that crosses one or two
 * of the edges where walls meet is unfolded flat across the edges it crosses. A group that
 * crosses all three wraps the corner and cannot lie flat: it is a corner family, keyed by
 * its 3D cells up to the corner's 6 symmetries (the permutations of x, y and z).
 *
 * Reading frames (which way is "up" for orientations). Each wall is read the way the player
 * sees it, as [h, v] with h to the right and v up:
 *   - left:  h runs toward the corner (-z), v up (y)
 *   - right: h runs away from the corner (x), v up (y)
 *   - floor: read as if folded down below the right wall: h = x, v = -z
 * In these frames the left/right and right/floor edges join seamlessly, but the left/floor
 * edge meets at a quarter turn (three right angles meet at a corner, not four). So a group
 * that crosses the left/floor edge has the cells on one side of it turned a quarter turn.
 *
 * @typedef {import('./adjacency.js').GridCell} GridCell
 * @typedef {import('./polyomino.js').Cell} Cell
 * @typedef {'left'|'right'|'floor'|'folded'} Place  one wall, or across edges where walls meet
 * @typedef {{ sig: string, orientation: number, place: Place, size: number }} GroupForm
 */
import { areNeighbors } from './adjacency.js';
import { canonicalSignature, orientationBits } from './polyomino.js';

/** Corner family signatures start with this; flat ones never do. */
export const CORNER_PREFIX = 'c:';

/** Orientations of a corner family: the 6 permutations of the axes. */
export const CORNER_ORIENTATION_COUNT = 6;

/** The corner's symmetries: permutations of [x, y, z], identity first. Bit i = permutation i. */
export const CORNER_SYMMETRIES = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/**
 * A family's record is one 32-bit number: the colors it was found in (bit = index in
 * COLOR_KEYS), its orientations, and its places.
 */
export const BITS = { color: 0, orientation: 8, place: 16 };
/** @type {Record<Place, number>} */
export const PLACE_BIT = { left: 0, right: 1, floor: 2, folded: 3 };
const WALLS_MASK = 0b111; // left, right and floor

/**
 * A cell's position in its wall's reading frame (see the top of this file).
 * @param {GridCell} c @returns {[number, number]} [h, v]
 */
export function wallFrame(c) {
    if (c.plane === 'left') return [-1 - c.gridZ, c.gridY];
    if (c.plane === 'right') return [c.gridX, c.gridY];
    return [c.gridX, -1 - c.gridZ];
}

/** @param {string} a @param {string} b */
const edgeName = (a, b) => [a, b].sort().join('/');

/**
 * The edges a group crosses: an edge is crossed when two neighboring cells of the group lie
 * on either side of it. Names are 'floor/left', 'floor/right' and 'left/right'.
 * @param {GridCell[]} cubes @returns {Set<string>}
 */
export function crossedEdges(cubes) {
    const edges = new Set();
    for (let i = 0; i < cubes.length; i++) {
        for (let j = i + 1; j < cubes.length; j++) {
            const a = cubes[i], b = cubes[j];
            if (a.plane !== b.plane && areNeighbors(a, b)) edges.add(edgeName(a.plane, b.plane));
        }
    }
    return edges;
}

/**
 * Lay a group that does not wrap the corner flat, in the reading frames, as [h, v] points.
 * If it crosses the left/floor edge, one side of that edge turns a quarter turn to meet the
 * other: the floor if the group also crosses left/right, the left wall if it also crosses
 * right/floor, and otherwise the side with fewer of the group's cells (the floor on a tie).
 * @param {GridCell[]} cubes  a connected group @param {Set<string>} edges  its crossedEdges
 * @returns {[number, number][]}
 */
export function unfold(cubes, edges) {
    const points = cubes.map(wallFrame);
    if (!edges.has('floor/left')) return points;
    const count = (plane) => cubes.filter(c => c.plane === plane).length;
    const turnFloor = edges.has('left/right') || (!edges.has('floor/right') && count('left') >= count('floor'));
    return points.map(([h, v], i) => {
        const plane = cubes[i].plane;
        if (turnFloor && plane === 'floor') return [v, -1 - h];   // floor joins the left wall's bottom
        if (!turnFloor && plane === 'left') return [-1 - v, h];   // left wall joins the floor's left side
        return [h, v];
    });
}

/** @param {number[][]} cells */
const cornerSig = (cells) => cells.map(p => p.join(',')).sort().join('|');

/**
 * A corner family's signature and orientation: the group's [gridX, gridY, gridZ] cells (each
 * wall's fixed coordinate is -1, so the corner stays put), up to the 6 axis permutations.
 * @param {GridCell[]} cubes @returns {{ sig: string, orientation: number }}
 */
export function cornerForm(cubes) {
    const cells = cubes.map(c => [c.gridX, c.gridY, c.gridZ]);
    const permute = (pts, p) => pts.map(pt => p.map(i => pt[i]));
    const canon = CORNER_SYMMETRIES.map(p => cornerSig(permute(cells, p))).sort()[0];
    const canonCells = canon.split('|').map(s => s.split(',').map(Number));
    const found = cornerSig(cells);
    let orientation = 0;
    CORNER_SYMMETRIES.forEach((p, i) => { if (cornerSig(permute(canonCells, p)) === found) orientation |= 1 << i; });
    return { sig: CORNER_PREFIX + canon, orientation };
}

/**
 * The family of a matched group, the orientation it was found in, and where.
 * @param {GridCell[]} cubes  a connected group (as findMatches returns them)
 * @returns {GroupForm}
 */
export function groupForm(cubes) {
    const edges = crossedEdges(cubes);
    if (edges.size === 3) return { ...cornerForm(cubes), place: 'folded', size: cubes.length };
    const cells = unfold(cubes, edges).map(([h, v]) => /** @type {Cell} */ ([-v, h])); // rows grow downward
    const planes = new Set(cubes.map(c => c.plane));
    const place = planes.size > 1 ? 'folded' : /** @type {Place} */ (cubes[0].plane);
    return { sig: canonicalSignature(cells), orientation: orientationBits(cells), place, size: cubes.length };
}

/** @param {string} sig */
export const isCornerFamily = (sig) => sig.startsWith(CORNER_PREFIX);

/** Cells in a family. @param {string} sig */
export const familySize = (sig) => sig.split('|').length;

/** The orientation mask with every orientation found. @param {string} sig */
export const allOrientations = (sig) => (1 << (isCornerFamily(sig) ? CORNER_ORIENTATION_COUNT : 8)) - 1;

/**
 * The bits one find adds to a family's record.
 * @param {{ orientation: number, place: Place }} form
 * @param {number} colorIndex  index in COLOR_KEYS (-1, an unknown color, sets no color bit)
 */
export function findBits({ orientation, place }, colorIndex) {
    const color = colorIndex >= 0 ? 1 << (BITS.color + colorIndex) : 0;
    return (color | (orientation << BITS.orientation) | (1 << (BITS.place + PLACE_BIT[place]))) >>> 0;
}

/** @param {number} bits */
export const colorMask = (bits) => (bits >>> BITS.color) & 0xFF;
/** @param {number} bits */
export const orientationMask = (bits) => (bits >>> BITS.orientation) & 0xFF;
/** @param {number} bits */
export const placeMask = (bits) => (bits >>> BITS.place) & 0xF;

/** @param {number} v */
export function popcount(v) {
    let n = 0;
    for (let x = v >>> 0; x; x &= x - 1) n++;
    return n;
}

/**
 * The completions to celebrate, as booleans:
 *  - rainbow: found in every color in play
 *  - orientations: found in all its orientations (8 flat, 6 at the corner)
 *  - walls: found on the left wall, the right wall and the floor (flat families only; a shape
 *    too big for one wall can never complete this)
 * @param {string} sig @param {number} bits @param {number[]} colorsInPlay  indexes in COLOR_KEYS
 */
export function completions(sig, bits, colorsInPlay) {
    const inPlay = colorsInPlay.reduce((m, i) => m | (1 << i), 0);
    return {
        rainbow: inPlay !== 0 && (colorMask(bits) & inPlay) === inPlay,
        orientations: orientationMask(bits) === allOrientations(sig),
        walls: !isCornerFamily(sig) && (placeMask(bits) & WALLS_MASK) === WALLS_MASK,
    };
}

/**
 * How complete a family is, 0 to 1: the mean of the colors in play, the orientations and
 * (flat families) the walls it was found in. Sorts the Collection by completion.
 * @param {string} sig @param {number} bits @param {number[]} colorsInPlay
 */
export function completionScore(sig, bits, colorsInPlay) {
    const inPlay = colorsInPlay.reduce((m, i) => m | (1 << i), 0);
    const parts = [
        colorsInPlay.length ? popcount(colorMask(bits) & inPlay) / colorsInPlay.length : 0,
        popcount(orientationMask(bits)) / popcount(allOrientations(sig)),
    ];
    if (!isCornerFamily(sig)) parts.push(popcount(placeMask(bits) & WALLS_MASK) / 3);
    return parts.reduce((a, b) => a + b, 0) / parts.length;
}

/** Named families, as [row, col] cells of any orientation: the tetromino and pentomino letters. */
const NAMED = [
    ['Line (3)', [[0, 0], [0, 1], [0, 2]]],
    ['Elbow', [[0, 0], [1, 0], [1, 1]]],
    ['Line (4)', [[0, 0], [0, 1], [0, 2], [0, 3]]],
    ['Square', [[0, 0], [0, 1], [1, 0], [1, 1]]],
    ['T-Shape', [[0, 0], [0, 1], [0, 2], [1, 1]]],
    ['S-Shape', [[0, 1], [0, 2], [1, 0], [1, 1]]],
    ['L-Shape', [[0, 0], [1, 0], [2, 0], [2, 1]]],
    ['Line (5)', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]],
    ['Plus', [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]]],
    ['U-Shape', [[0, 0], [0, 2], [1, 0], [1, 1], [1, 2]]],
    ['F-Pentomino', [[0, 1], [0, 2], [1, 0], [1, 1], [2, 1]]],
    ['L-Pentomino', [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1]]],
    ['N-Pentomino', [[0, 1], [1, 1], [2, 0], [2, 1], [3, 0]]],
    ['P-Pentomino', [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]]],
    ['T-Pentomino', [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]]],
    ['V-Pentomino', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]],
    ['W-Pentomino', [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]]],
    ['Y-Pentomino', [[0, 1], [1, 0], [1, 1], [2, 1], [3, 1]]],
    ['Z-Pentomino', [[0, 0], [0, 1], [1, 1], [2, 1], [2, 2]]],
    ['Big U', [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1], [2, 2]]],
];

/** Family signature -> name, for the named families. */
export const FAMILY_NAMES = new Map(NAMED.map(([name, cells]) => [canonicalSignature(/** @type {Cell[]} */ (cells)), name]));

/** A family's display name: its name, or how many cubes it has. @param {string} sig */
export function familyName(sig) {
    return FAMILY_NAMES.get(sig) ?? `${familySize(sig)}-cube ${isCornerFamily(sig) ? 'corner' : 'shape'}`;
}

/**
 * The 0.9 Collection's named shapes, as the families they belong to now. 'blob' (any 6+
 * cells), 'bridge', 'trifecta' and 'panel-clear' have no single family.
 * @type {Record<string, string>} 0.9 shape key -> family signature
 */
export const SHAPES_0_9_FAMILIES = Object.fromEntries([
    ['line-3', 'Line (3)'], ['line-4', 'Line (4)'], ['line-5', 'Line (5)'],
    ['l-shape', 'L-Shape'], ['j-shape', 'L-Shape'], ['t-shape', 'T-Shape'], ['square', 'Square'],
    ['s-shape', 'S-Shape'], ['plus', 'Plus'], ['c-shape', 'U-Shape'], ['u-shape', 'U-Shape'],
    ['C-shape', 'Big U'], ['U-shape', 'Big U'],
].map(([key, name]) => [key, [...FAMILY_NAMES].find(([, n]) => n === name)[0]]));
