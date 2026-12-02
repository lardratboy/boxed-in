/**
 * Shapes for the Collection: the catalog shown to the player and the classifier that
 * names each matched group. Pure; extracted from GoalsManager in the original.
 *
 * @typedef {import('./adjacency.js').GridCell} GridCell
 */

/**
 * Catalog of collectible shapes, in Collection order. Keys are stored in the player's
 * saved progress (localStorage 'boxedIn_goals'), so never rename them.
 */
export const SHAPES = {
    'line-3':   { name: 'Line (3)',   icon: '➖', description: '3 cubes in a row' },
    'line-4':   { name: 'Line (4)',   icon: '➕', description: '4 cubes in a row' },
    'line-5':   { name: 'Line (5)',   icon: '📏', description: '5 cubes in a row' },
    'l-shape':  { name: 'L-Shape',    icon: '🔲', description: 'L-shaped match' },
    't-shape':  { name: 'T-Shape',    icon: '🔳', description: 'T-shaped match' },
    'square':   { name: 'Square',     icon: '⬜', description: '2×2 block' },
    'j-shape':  { name: 'J-Shape',    icon: '🔷', description: 'J-shaped match' },
    's-shape':  { name: 'S-Shape',    icon: '🔶', description: 'S-shaped match' },
    'plus':     { name: 'Plus',       icon: '✚', description: 'Plus-shaped match' },
    'c-shape':  { name: 'c-Shape',    icon: '🇨', description: 'Small C (5 cubes)' },
    'C-shape':  { name: 'C-Shape',    icon: '©', description: 'Big C (7 cubes)' },
    'u-shape':  { name: 'u-Shape',    icon: '🧲', description: 'Small U (5 cubes)' },
    'U-shape':  { name: 'U-Shape',    icon: '🏆', description: 'Big U (7 cubes)' },
    'bridge':   { name: 'Bridge',     icon: '🌉', description: 'Match spans 2 faces' },
    'trifecta': { name: 'Trifecta',   icon: '👑', description: 'Match spans all 3 faces' },
    'panel-clear': { name: 'Panel Clear', icon: '💎', description: 'Entire 5×5 face cleared' },
    'blob':     { name: 'Blob',       icon: '🫠', description: 'Large irregular (6+)' },
};

/**
 * Face patterns as [x, y] cells. Checked in this order and the first match wins, which
 * makes 'u-shape' and 'U-shape' unreachable: they are rotations of 'c-shape' and
 * 'C-shape' (see Backlog in docs/ROADMAP.md). Kept as is for parity.
 */
export const PATTERNS = {
    'line-3':  [[0,0], [1,0], [2,0]],
    'line-4':  [[0,0], [1,0], [2,0], [3,0]],
    'line-5':  [[0,0], [1,0], [2,0], [3,0], [4,0]],
    'l-shape': [[0,0], [1,0], [2,0], [2,1]],
    'j-shape': [[0,0], [1,0], [2,0], [0,1]],
    't-shape': [[0,0], [1,0], [2,0], [1,1]],
    'square':  [[0,0], [1,0], [0,1], [1,1]],
    's-shape': [[1,0], [2,0], [0,1], [1,1]],
    'plus':    [[1,0], [0,1], [1,1], [2,1], [1,2]],
    'c-shape': [[0,0], [1,0], [0,1], [0,2], [1,2]],
    'C-shape': [[0,0], [1,0], [2,0], [0,1], [0,2], [1,2], [2,2]],
    'u-shape': [[0,0], [2,0], [0,1], [1,1], [2,1]],
    'U-shape': [[0,0], [2,0], [0,1], [2,1], [0,2], [1,2], [2,2]],
};

/**
 * A cube's 2D position within its own face: floor (gridX, gridZ), left (gridZ, gridY),
 * right (gridX, gridY).
 * @param {GridCell} cube @returns {[number, number]}
 */
export function getLocal2D(cube) {
    const p = cube.plane;
    if (p === 'floor') return [cube.gridX, cube.gridZ];
    if (p === 'left') return [cube.gridZ, cube.gridY];
    return [cube.gridX, cube.gridY];
}

/** Translate coordinates so the smallest x and y are 0. @param {[number, number][]} coords */
export function normalizeCoords(coords) {
    const minX = Math.min(...coords.map(c => c[0]));
    const minY = Math.min(...coords.map(c => c[1]));
    return coords.map(([x, y]) => [x - minX, y - minY]);
}

/** Rotate 90 degrees: (x, y) -> (-y, x). Mirror images are never produced. @param {[number, number][]} coords */
export function rotatePattern(coords) { return coords.map(([x, y]) => [-y, x]); }

/** @param {Set<string>} s1 @param {Set<string>} s2 @returns {boolean} */
export function coordSetsEqual(s1, s2) {
    if (s1.size !== s2.size) return false;
    for (const item of s1) if (!s2.has(item)) return false;
    return true;
}

/**
 * Name the shape a matched group makes, for the Collection.
 * - Cubes on 3 faces: 'trifecta'; on 2 faces: 'bridge'.
 * - Otherwise the first entry of PATTERNS that equals the group under one of 4 rotations
 *   (translation ignored, mirroring not tried).
 * - Otherwise 'blob' for 6+ cubes, else null (the match is not recorded at all).
 * @param {GridCell[]} cubes @returns {string|null} a SHAPES key, or null
 */
export function classifyShape(cubes) {
    const planes = new Set(cubes.map(c => c.plane));
    if (planes.size > 1) return planes.size === 3 ? 'trifecta' : 'bridge';

    const coords = cubes.map(c => getLocal2D(c));
    const normalized = normalizeCoords(coords);
    const coordSet = new Set(normalized.map(([x, y]) => `${x},${y}`));

    for (const [name, pattern] of Object.entries(PATTERNS)) {
        let rotated = [...pattern];
        for (let r = 0; r < 4; r++) {
            const normPattern = normalizeCoords(rotated);
            const patternSet = new Set(normPattern.map(([x, y]) => `${x},${y}`));
            if (coordSetsEqual(coordSet, patternSet)) return name;
            rotated = rotatePattern(rotated);
        }
    }
    return cubes.length >= 6 ? 'blob' : null;
}
