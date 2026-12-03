/**
 * Test helper: every fixed polyomino (rotations and mirror images counted separately), and
 * a way to put flat shapes onto the board's walls.
 */

/** Cells [x, y] moved so the smallest x and y are 0, sorted. */
export const normalize = (cells) => {
  const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};
export const key = (cells) => JSON.stringify(normalize(cells));
export const rotate = (cells) => normalize(cells.map(([x, y]) => [-y, x]));
export const mirror = (cells) => normalize(cells.map(([x, y]) => [-x, y]));
/** Width and height of normalized cells. */
export const extent = (cells) => [Math.max(...cells.map((c) => c[0])) + 1, Math.max(...cells.map((c) => c[1])) + 1];

/** Every fixed polyomino of 1..maxSize cells, normalized. */
export function polyominoes(maxSize) {
  let level = new Map([[key([[0, 0]]), [[0, 0]]]]);
  const all = [...level.values()];
  for (let size = 2; size <= maxSize; size++) {
    const next = new Map();
    for (const cells of level.values()) {
      const taken = new Set(cells.map((c) => `${c}`));
      for (const [x, y] of cells) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const cell = [x + dx, y + dy];
          if (taken.has(`${cell}`)) continue;
          const grown = normalize([...cells, cell]);
          next.set(key(grown), grown);
        }
      }
    }
    all.push(...next.values());
    level = next;
  }
  return all;
}

/** Fixed polyominoes by size (OEIS A001168) and free ones (A000105), for 1..7 cells. */
export const FIXED_COUNTS = [1, 2, 6, 19, 63, 216, 760];
export const FREE_COUNTS = [1, 1, 2, 5, 12, 35, 108];
