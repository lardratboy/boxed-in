/**
 * Adjacency on the three-wall board, including across the edges where walls meet.
 * Pure functions over anything with { plane, gridX, gridY, gridZ }.
 * Face conventions are in CLAUDE.md ("Domain cheat-sheet").
 *
 * @typedef {'left'|'right'|'floor'} Plane
 * @typedef {{ plane: Plane, gridX: number, gridY: number, gridZ: number }} GridCell
 */

/**
 * 4-neighbor (von Neumann) adjacency: orthogonal neighbors on a face, plus the cell
 * directly across a shared edge.
 * @param {GridCell} c1 @param {GridCell} c2 @returns {boolean}
 */
export function canSwapVonNeumann(c1, c2) {
    const p1 = c1.plane, p2 = c2.plane;
    // Same plane
    if (p1 === p2) {
        if (p1 === 'left') { const dy = Math.abs(c1.gridY - c2.gridY), dz = Math.abs(c1.gridZ - c2.gridZ); return (dy === 1 && dz === 0) || (dy === 0 && dz === 1); }
        if (p1 === 'right') { const dx = Math.abs(c1.gridX - c2.gridX), dy = Math.abs(c1.gridY - c2.gridY); return (dx === 1 && dy === 0) || (dx === 0 && dy === 1); }
        const dx = Math.abs(c1.gridX - c2.gridX), dz = Math.abs(c1.gridZ - c2.gridZ); return (dx === 1 && dz === 0) || (dx === 0 && dz === 1);
    }
    // Cross-face
    if ((p1 === 'left' && p2 === 'floor') || (p1 === 'floor' && p2 === 'left')) { const L = p1 === 'left' ? c1 : c2, F = p1 === 'floor' ? c1 : c2; return L.gridY === 0 && F.gridX === 0 && L.gridZ === F.gridZ; }
    if ((p1 === 'right' && p2 === 'floor') || (p1 === 'floor' && p2 === 'right')) { const R = p1 === 'right' ? c1 : c2, F = p1 === 'floor' ? c1 : c2; return R.gridY === 0 && F.gridZ === 0 && R.gridX === F.gridX; }
    if ((p1 === 'left' && p2 === 'right') || (p1 === 'right' && p2 === 'left')) { const L = p1 === 'left' ? c1 : c2, R = p1 === 'right' ? c1 : c2; return L.gridZ === 0 && R.gridX === 0 && L.gridY === R.gridY; }
    return false;
}

/**
 * 8-neighbor (Moore) adjacency: also diagonals on a face, and the cells diagonally
 * across a shared edge. Note: true for a cell paired with itself.
 * @param {GridCell} c1 @param {GridCell} c2 @returns {boolean}
 */
export function canSwapMoore(c1, c2) {
    const p1 = c1.plane, p2 = c2.plane;
    if (p1 === p2) {
        if (p1 === 'left') return Math.abs(c1.gridY - c2.gridY) <= 1 && Math.abs(c1.gridZ - c2.gridZ) <= 1;
        if (p1 === 'right') return Math.abs(c1.gridX - c2.gridX) <= 1 && Math.abs(c1.gridY - c2.gridY) <= 1;
        return Math.abs(c1.gridX - c2.gridX) <= 1 && Math.abs(c1.gridZ - c2.gridZ) <= 1;
    }
    if ((p1 === 'left' && p2 === 'floor') || (p1 === 'floor' && p2 === 'left')) { const L = p1 === 'left' ? c1 : c2, F = p1 === 'floor' ? c1 : c2; return L.gridY === 0 && F.gridX === 0 && Math.abs(L.gridZ - F.gridZ) <= 1; }
    if ((p1 === 'right' && p2 === 'floor') || (p1 === 'floor' && p2 === 'right')) { const R = p1 === 'right' ? c1 : c2, F = p1 === 'floor' ? c1 : c2; return R.gridY === 0 && F.gridZ === 0 && Math.abs(R.gridX - F.gridX) <= 1; }
    if ((p1 === 'left' && p2 === 'right') || (p1 === 'right' && p2 === 'left')) { const L = p1 === 'left' ? c1 : c2, R = p1 === 'right' ? c1 : c2; return L.gridZ === 0 && R.gridX === 0 && Math.abs(L.gridY - R.gridY) <= 1; }
    return false;
}

/**
 * Is a swap legal under the given swap mode? 'free' allows any pair, 'moore' uses
 * 8-neighbor adjacency, anything else uses 4-neighbor adjacency.
 * @param {'neumann'|'moore'|'free'} mode @param {GridCell} c1 @param {GridCell} c2
 * @returns {boolean}
 */
export function canSwap(mode, c1, c2) {
    return mode === 'free' ? true : mode === 'moore' ? canSwapMoore(c1, c2) : canSwapVonNeumann(c1, c2);
}

/**
 * Neighbors for matching: always 4-neighbor, whatever the swap mode.
 * @param {GridCell} c1 @param {GridCell} c2 @returns {boolean}
 */
export function areNeighbors(c1, c2) {
    return canSwapVonNeumann(c1, c2); // Neighbors for matching are always Von Neumann
}

/**
 * Is `cube` 4-adjacent to the cell (plane, gx, gy, gz)? Used to pick refill colors.
 * On the same face it also requires the face's fixed coordinate to match (left: gx,
 * right: gz, floor: gy). The original's callers pass 0 there instead of -1, so
 * same-face neighbors never count (see Backlog in docs/ROADMAP.md). Kept as is for parity.
 * @param {GridCell} cube @param {Plane} plane @param {number} gx @param {number} gy @param {number} gz
 * @returns {boolean}
 */
export function isAdjacentToPosition(cube, plane, gx, gy, gz) {
    const cp = cube.plane;
    const cx = cube.gridX, cy = cube.gridY, cz = cube.gridZ;
    if (cp === plane) {
        if (plane === 'left') return Math.abs(cy - gy) + Math.abs(cz - gz) === 1 && cx === gx;
        if (plane === 'right') return Math.abs(cx - gx) + Math.abs(cy - gy) === 1 && cz === gz;
        return Math.abs(cx - gx) + Math.abs(cz - gz) === 1 && cy === gy;
    }
    // Cross-face
    if ((cp === 'left' && plane === 'floor') || (cp === 'floor' && plane === 'left')) {
        const [ly, lz] = cp === 'left' ? [cy, cz] : [gy, gz];
        const [fx, fz] = cp === 'floor' ? [cx, cz] : [gx, gz];
        return ly === 0 && fx === 0 && lz === fz;
    }
    if ((cp === 'right' && plane === 'floor') || (cp === 'floor' && plane === 'right')) {
        const [ry, rx] = cp === 'right' ? [cy, cx] : [gy, gx];
        const [fx, fz] = cp === 'floor' ? [cx, cz] : [gx, gz];
        return ry === 0 && fz === 0 && rx === fx;
    }
    if ((cp === 'left' && plane === 'right') || (cp === 'right' && plane === 'left')) {
        const [lz, ly] = cp === 'left' ? [cz, cy] : [gz, gy];
        const [rx, ry] = cp === 'right' ? [cx, cy] : [gx, gy];
        return lz === 0 && rx === 0 && ly === ry;
    }
    return false;
}
