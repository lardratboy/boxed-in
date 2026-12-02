import { describe, it, expect } from 'vitest';
import { COLOR_KEYS } from '../../src/config.js';
import { LogicalCube } from '../../src/core/cube.js';
import { detectLineClears, findMatches, pickSmartColor, wouldCreateMatch } from '../../src/core/matching.js';
import { mulberry32 } from '../../src/core/rng.js';
import { loadOriginalFunction } from './original-source.js';

const N = 5;
const FACES = {
  left: (a, b) => [-1, a, b],   // (gridY, gridZ)
  right: (a, b) => [b, a, -1],  // (gridY, gridX)
  floor: (a, b) => [a, -1, b],  // (gridX, gridZ)
};
const cube = (plane, a, b, colorKey) => {
  const [x, y, z] = FACES[plane](a, b);
  return new LogicalCube(x, y, z, plane, colorKey, { x: 0, y: 0, z: 0 });
};

/** A full random board; some cubes optionally mid-clear (matchPhase 1-2) or dying. */
function randomBoard(rng, colors, { clearing = 0 } = {}) {
  const cubes = [];
  for (const plane of Object.keys(FACES)) for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    const c = cube(plane, a, b, colors[Math.floor(rng() * colors.length)]);
    if (rng() < clearing) { if (rng() < 0.5) c.isDying = true; else c.matchPhase = 1 + Math.floor(rng() * 2); }
    cubes.push(c);
  }
  return cubes;
}

// The original functions, with their globals supplied.
const origVN = loadOriginalFunction('canSwapVonNeumann');
const origAreNeighbors = loadOriginalFunction('areNeighbors', { canSwapVonNeumann: origVN });
const origAdj = loadOriginalFunction('isAdjacentToPosition');
const original = {
  findMatches: (cubes, min) => loadOriginalFunction('findMatches', { logicalCubes: cubes, minMatchSize: min, areNeighbors: origAreNeighbors })(),
  detectLineClears: (cubes) => loadOriginalFunction('detectLineClears', { logicalCubes: cubes, gridSize: N })(),
  wouldCreateMatch: (cubes, min, ...args) =>
    loadOriginalFunction('wouldCreateMatch', { logicalCubes: cubes, minMatchSize: min, isAdjacentToPosition: origAdj })(...args),
  pickSmartColor(cubes, colorKeys, min, random, ...args) {
    const wcm = loadOriginalFunction('wouldCreateMatch', { logicalCubes: cubes, minMatchSize: min, isAdjacentToPosition: origAdj });
    const fy = loadOriginalFunction('fisherYatesShuffle', { gameRandom: random });
    return loadOriginalFunction('pickSmartColor', {
      fisherYatesShuffle: fy, gameRandom: random, activeColorKeys: colorKeys, wouldCreateMatch: wcm,
    })(...args);
  },
};

const indexGroups = (cubes, groups) => groups.map((g) => g.map((c) => cubes.indexOf(c)));

describe('matches the original prototype', () => {
  it('findMatches on 600 random boards (3-8 colors, match 3-5, some cubes mid-clear)', () => {
    const rng = mulberry32(11);
    for (let i = 0; i < 600; i++) {
      const colors = COLOR_KEYS.slice(0, 3 + (i % 6));
      const min = 3 + (i % 3);
      const cubes = randomBoard(rng, colors, { clearing: i % 4 === 0 ? 0.2 : 0 });
      expect(indexGroups(cubes, findMatches(cubes, min))).toEqual(indexGroups(cubes, original.findMatches(cubes, min)));
    }
  });

  it('detectLineClears on 2000 random clearing patterns', () => {
    const rng = mulberry32(12);
    for (let i = 0; i < 2000; i++) {
      const cubes = randomBoard(rng, ['red']);
      // Mark a few random whole lines plus noise as clearing.
      for (let k = 0; k < (i % 4); k++) {
        const plane = Object.keys(FACES)[Math.floor(rng() * 3)], row = Math.floor(rng() * N), alongA = rng() < 0.5;
        for (const c of cubes) {
          if (c.plane !== plane) continue;
          const [a, b] = plane === 'left' ? [c.gridY, c.gridZ] : plane === 'right' ? [c.gridY, c.gridX] : [c.gridX, c.gridZ];
          if ((alongA ? a : b) === row) c.matchPhase = 1;
        }
      }
      for (const c of cubes) if (rng() < 0.15) c.isDying = true;
      expect(detectLineClears(cubes)).toBe(original.detectLineClears(cubes));
    }
  });

  it('wouldCreateMatch for every cell, color and match size on 100 boards', () => {
    const rng = mulberry32(13);
    for (let i = 0; i < 100; i++) {
      const cubes = randomBoard(rng, COLOR_KEYS.slice(0, 4), { clearing: 0.1 });
      for (const t of cubes) for (const color of COLOR_KEYS.slice(0, 4)) for (const min of [3, 4, 5]) {
        for (const fixed of [-1, 0]) { // the real fixed coordinate, and the 0 gravity passes
          const pos = [t.gridX, t.gridY, t.gridZ];
          pos[{ left: 0, floor: 1, right: 2 }[t.plane]] = fixed;
          expect(wouldCreateMatch(cubes, min, t.plane, ...pos, color))
            .toBe(original.wouldCreateMatch(cubes, min, t.plane, ...pos, color));
        }
      }
    }
  });

  it('pickSmartColor: same color and same RNG consumption on 300 boards', () => {
    const rng = mulberry32(14);
    for (let i = 0; i < 300; i++) {
      const colors = COLOR_KEYS.slice(0, 5 + (i % 4));
      const min = 3 + (i % 3);
      const cubes = randomBoard(rng, colors);
      const seed = Math.floor(rng() * 2 ** 31);
      const ours = mulberry32(seed), theirs = mulberry32(seed);
      for (const t of cubes.filter((_, k) => k % 7 === 0)) {
        const args = [t.plane, t.plane === 'left' ? 0 : t.gridX, t.plane === 'floor' ? 0 : t.gridY, t.plane === 'right' ? 0 : t.gridZ];
        expect(pickSmartColor(cubes, colors, min, ours, ...args)).toBe(original.pickSmartColor(cubes, colors, min, theirs, ...args));
        expect(ours.getState()).toBe(theirs.getState());
      }
    }
  });
});

describe('rules', () => {
  it('a straight run of minMatchSize matches; one fewer does not', () => {
    const row = (n) => [...Array(n).keys()].map((b) => cube('floor', 0, b, 'red'));
    expect(findMatches(row(3), 3)).toHaveLength(1);
    expect(findMatches(row(3), 4)).toHaveLength(0);
  });

  it('groups connect across the edge between two faces', () => {
    const group = [cube('left', 0, 2, 'blue'), cube('floor', 0, 2, 'blue'), cube('floor', 1, 2, 'blue')];
    expect(findMatches(group, 3)).toEqual([group]);
  });

  it('cubes being cleared or dying never match', () => {
    const cs = [0, 1, 2].map((b) => cube('right', 0, b, 'red'));
    cs[1].matchPhase = 1;
    expect(findMatches(cs, 2)).toEqual([]);
    cs[1].matchPhase = 0; cs[1].isDying = true;
    expect(findMatches(cs, 2)).toEqual([]);
  });

  it('a whole face being cleared counts 10 lines (5 rows + 5 columns)', () => {
    const face = [];
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const c = cube('right', a, b, 'red'); c.matchPhase = 1; face.push(c); }
    expect(detectLineClears(face)).toBe(10);
  });

  it('pickSmartColor makes colors.length random calls (shuffle + odds draw)', () => {
    let calls = 0;
    const rng = mulberry32(1);
    pickSmartColor([], COLOR_KEYS.slice(0, 6), 4, () => { calls++; return rng(); }, 'floor', 0, 0, 0);
    expect(calls).toBe(6);
  });
});
