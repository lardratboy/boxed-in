/**
 * Free polyominoes: the canonical signature of a flat shape and the orientations it was
 * found in. After original/shapecollector.html (getCanonicalSignature, computePermBits).
 * Pure.
 *
 * Cells are [row, col]: rows grow downward and columns to the right, as the shape is drawn.
 * A signature lists the cells, moved so the smallest row and column are 0 and sorted, as
 * "r,c|r,c|...". A family's canonical signature is the lexically smallest signature among
 * its 8 rotations and reflections, so an S and a Z (or an L and a J) are one family.
 *
 * @typedef {[number, number]} Cell
 */

/** Orientations of a flat shape: 4 rotations, then the 4 reflections. */
export const ORIENTATION_COUNT = 8;

/**
 * The 8 symmetries of the square, in the prototype's order: rotations by 0, 90, 180 and
 * 270 degrees, then the mirror image of each. Bit i of an orientation mask means "transform
 * i of the canonical form".
 * @type {((cell: Cell) => Cell)[]}
 */
export const SQUARE_SYMMETRIES = [
    ([r, c]) => [r, c],
    ([r, c]) => [c, -r],
    ([r, c]) => [-r, -c],
    ([r, c]) => [-c, r],
    ([r, c]) => [r, -c],
    ([r, c]) => [c, r],
    ([r, c]) => [-r, c],
    ([r, c]) => [-c, -r],
];

/** Move the cells so the smallest row and column are 0, and sort them. @param {Cell[]} cells @returns {Cell[]} */
export function normalizeCells(cells) {
    const minR = Math.min(...cells.map(c => c[0]));
    const minC = Math.min(...cells.map(c => c[1]));
    return cells.map(([r, c]) => /** @type {Cell} */ ([r - minR, c - minC])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** @param {Cell[]} cells @returns {string} */
export function cellsToSig(cells) {
    return normalizeCells(cells).map(([r, c]) => `${r},${c}`).join('|');
}

/** @param {string} sig @returns {Cell[]} */
export function parseSig(sig) {
    return sig.split('|').map(s => { const p = s.split(','); return /** @type {Cell} */ ([+p[0], +p[1]]); });
}

/** The family: the lexically smallest signature of the 8 orientations. @param {Cell[]} cells @returns {string} */
export function canonicalSignature(cells) {
    return SQUARE_SYMMETRIES.map(t => cellsToSig(cells.map(t))).sort()[0];
}

/**
 * Which orientations these cells are, as a mask: bit i is set when transform i of the
 * canonical form gives these cells. A symmetric shape sets several bits at once (a square
 * sets all 8), so every family can complete all 8.
 * @param {Cell[]} cells @returns {number}
 */
export function orientationBits(cells) {
    const canon = parseSig(canonicalSignature(cells));
    const found = cellsToSig(cells);
    let mask = 0;
    SQUARE_SYMMETRIES.forEach((t, i) => { if (cellsToSig(canon.map(t)) === found) mask |= 1 << i; });
    return mask;
}
