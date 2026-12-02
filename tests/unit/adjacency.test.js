import { describe, it, expect } from 'vitest';
import {
  areNeighbors, canSwap, canSwapMoore, canSwapVonNeumann, isAdjacentToPosition,
} from '../../src/core/adjacency.js';
import { loadOriginalFunction } from './original-source.js';

// Cells in the board's own coordinates (see the face table in CLAUDE.md).
const left = (y, z) => ({ plane: 'left', gridX: -1, gridY: y, gridZ: z });
const right = (x, y) => ({ plane: 'right', gridX: x, gridY: y, gridZ: -1 });
const floor = (x, z) => ({ plane: 'floor', gridX: x, gridY: -1, gridZ: z });
const N = 5;
const range = [...Array(N).keys()];
const ALL = [
  ...range.flatMap((a) => range.map((b) => left(a, b))),
  ...range.flatMap((a) => range.map((b) => right(a, b))),
  ...range.flatMap((a) => range.map((b) => floor(a, b))),
];
const label = (c) => `${c.plane}(${c.gridX},${c.gridY},${c.gridZ})`;

/** Distinct unordered pairs of different cells satisfying `rel`. */
function countPairs(rel) {
  let n = 0;
  for (let i = 0; i < ALL.length; i++) for (let j = i + 1; j < ALL.length; j++) if (rel(ALL[i], ALL[j])) n++;
  return n;
}

describe('matches the original prototype on every pair of cells', () => {
  for (const name of ['canSwapVonNeumann', 'canSwapMoore', 'isAdjacentToPosition']) {
    // eslint-disable-next-line no-unused-vars
    const original = loadOriginalFunction(name);
    const ours = { canSwapVonNeumann, canSwapMoore, isAdjacentToPosition }[name];
    it(name, () => {
      for (const a of ALL) {
        for (const b of ALL) {
          if (name === 'isAdjacentToPosition') {
            // Both the real fixed coordinate (-1) and the 0 the original's refill code passes.
            for (const fixed of [-1, 0]) {
              const t = { ...b, ...(b.plane === 'left' ? { gridX: fixed } : b.plane === 'right' ? { gridZ: fixed } : { gridY: fixed }) };
              expect(ours(a, t.plane, t.gridX, t.gridY, t.gridZ), `${label(a)} ~ ${label(t)}`)
                .toBe(original(a, t.plane, t.gridX, t.gridY, t.gridZ));
            }
          } else {
            expect(ours(a, b), `${label(a)} ~ ${label(b)}`).toBe(original(a, b));
          }
        }
      }
    });
  }
});

describe('rules', () => {
  it('4-neighbor: 40 pairs per face plus 5 across each of the 3 edges = 135', () => {
    expect(countPairs(canSwapVonNeumann)).toBe(3 * 40 + 3 * 5);
  });

  it('8-neighbor: 72 pairs per face plus 13 across each of the 3 edges = 255', () => {
    expect(countPairs(canSwapMoore)).toBe(3 * 72 + 3 * 13);
  });

  it('is symmetric', () => {
    for (const a of ALL) for (const b of ALL) {
      expect(canSwapVonNeumann(a, b)).toBe(canSwapVonNeumann(b, a));
      expect(canSwapMoore(a, b)).toBe(canSwapMoore(b, a));
    }
  });

  it('matching always uses 4-neighbor adjacency', () => {
    for (const a of ALL) for (const b of ALL) expect(areNeighbors(a, b)).toBe(canSwapVonNeumann(a, b));
  });

  it('the three corner cubes are mutually adjacent', () => {
    const [l, r, f] = [left(0, 0), right(0, 0), floor(0, 0)];
    for (const [a, b] of [[l, r], [l, f], [r, f]]) expect(canSwapVonNeumann(a, b)).toBe(true);
  });
});

// Each edge: a cell on one face's edge row, and its counterpart on the other face, indexed along the edge.
const EDGES = {
  'left/floor (along z)': { a: (i) => left(0, i), b: (i) => floor(0, i), awayA: (i) => left(1, i), awayB: (i) => floor(1, i) },
  'right/floor (along x)': { a: (i) => right(i, 0), b: (i) => floor(i, 0), awayA: (i) => right(i, 1), awayB: (i) => floor(i, 1) },
  'left/right (along y)': { a: (i) => left(i, 0), b: (i) => right(0, i), awayA: (i) => left(i, 1), awayB: (i) => right(1, i) },
};
const MODES = ['neumann', 'moore', 'free'];

describe.each(Object.entries(EDGES))('edge %s', (_, e) => {
  it.each(MODES)('directly across is swappable in %s mode', (mode) => {
    for (const i of range) expect(canSwap(mode, e.a(i), e.b(i)), `i=${i}`).toBe(true);
  });

  it.each([['neumann', false], ['moore', true], ['free', true]])(
    'diagonally across is swappable in %s mode: %s', (mode, expected) => {
      for (const i of range) for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= N) continue;
        expect(canSwap(mode, e.a(i), e.b(j)), `i=${i} j=${j}`).toBe(expected);
      }
    });

  it.each([['neumann', false], ['moore', false], ['free', true]])(
    'one row back from the edge is swappable across it in %s mode: %s', (mode, expected) => {
      for (const i of range) {
        expect(canSwap(mode, e.awayA(i), e.b(i)), `awayA i=${i}`).toBe(expected);
        expect(canSwap(mode, e.a(i), e.awayB(i)), `awayB i=${i}`).toBe(expected);
      }
    });

  it('matching neighbors across it are only the cells directly across', () => {
    for (const i of range) for (const j of range) {
      expect(areNeighbors(e.a(i), e.b(j)), `i=${i} j=${j}`).toBe(i === j);
    }
  });
});

describe('canSwap', () => {
  it('free mode allows any pair, including across non-adjacent faces', () => {
    expect(canSwap('free', left(4, 4), right(4, 4))).toBe(true);
  });

  it('an unknown mode falls back to 4-neighbor', () => {
    for (const a of ALL) for (const b of ALL) expect(canSwap('bogus', a, b)).toBe(canSwapVonNeumann(a, b));
  });
});

describe('isAdjacentToPosition', () => {
  it('agrees with 4-neighbor adjacency when given the real fixed coordinate', () => {
    for (const a of ALL) for (const b of ALL) {
      expect(isAdjacentToPosition(a, b.plane, b.gridX, b.gridY, b.gridZ)).toBe(canSwapVonNeumann(a, b));
    }
  });

  // Pins the prototype bug kept for parity (docs/ROADMAP.md Backlog): the refill code passes 0
  // for the face's fixed coordinate, so same-face neighbors are never found. Fixing that in
  // Phase 2 should flip this test.
  it('never finds same-face neighbors when the fixed coordinate is 0 (prototype bug)', () => {
    const zeroFixed = { left: (c) => [0, c.gridY, c.gridZ], right: (c) => [c.gridX, c.gridY, 0], floor: (c) => [c.gridX, 0, c.gridZ] };
    for (const a of ALL) for (const b of ALL) {
      if (a.plane !== b.plane) continue;
      expect(isAdjacentToPosition(a, b.plane, ...zeroFixed[b.plane](b))).toBe(false);
    }
  });
});
