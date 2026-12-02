import { describe, it, expect } from 'vitest';
import { PATTERNS, SHAPES, classifyShape, getLocal2D } from '../../src/core/shapes.js';
import { loadOriginalClass, memoryStorage } from './original-source.js';

const N = 5;
const PLANES = ['left', 'right', 'floor'];

/** Put face-local (u, v) cells onto a face, using the same mapping as getLocal2D. */
const place = {
  floor: ([u, v]) => ({ plane: 'floor', gridX: u, gridY: -1, gridZ: v }),
  left: ([u, v]) => ({ plane: 'left', gridX: -1, gridY: v, gridZ: u }),
  right: ([u, v]) => ({ plane: 'right', gridX: u, gridY: v, gridZ: -1 }),
};
const onFace = (plane, cells, du = 0, dv = 0) => cells.map(([u, v]) => place[plane]([u + du, v + dv]));

const normalize = (cells) => {
  const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};
const key = (cells) => JSON.stringify(normalize(cells));
const rotate = (cells) => normalize(cells.map(([x, y]) => [-y, x]));
const mirror = (cells) => normalize(cells.map(([x, y]) => [-x, y]));
const extent = (cells) => Math.max(...cells.flat()) + 1;

/** Every fixed polyomino (rotations/mirrors counted separately) of 1..maxSize cells. */
function polyominoes(maxSize) {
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

const POLYOMINOES = polyominoes(7);
const FITS = POLYOMINOES.filter((p) => extent(p) <= N);

describe('polyomino enumeration (test helper)', () => {
  it('produces the known counts of fixed polyominoes (OEIS A001168)', () => {
    const bySize = [1, 2, 3, 4, 5, 6, 7].map((n) => POLYOMINOES.filter((p) => p.length === n).length);
    expect(bySize).toEqual([1, 2, 6, 19, 63, 216, 760]);
  });
});

describe('matches the original GoalsManager.classifyShape', () => {
  const GoalsManager = loadOriginalClass('GoalsManager', {
    localStorage: memoryStorage(), soundManager: {}, document: undefined,
  });
  const original = new GoalsManager();

  it('for every polyomino of up to 7 cells, on every face, at every position that fits', () => {
    let checked = 0;
    for (const poly of FITS) {
      const w = Math.max(...poly.map((c) => c[0])) + 1, h = Math.max(...poly.map((c) => c[1])) + 1;
      for (const plane of PLANES) {
        for (let du = 0; du + w <= N; du++) for (let dv = 0; dv + h <= N; dv++) {
          const cubes = onFace(plane, poly, du, dv);
          expect(classifyShape(cubes), `${plane} ${key(poly)} +${du},${dv}`).toBe(original.classifyShape(cubes));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it('for random groups spread over two or three faces', () => {
    let seed = 7;
    const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
    for (let i = 0; i < 2000; i++) {
      const size = 2 + rand(12);
      const cubes = Array.from({ length: size }, () => place[PLANES[rand(3)]]([rand(N), rand(N)]));
      expect(classifyShape(cubes)).toBe(original.classifyShape(cubes));
    }
  });
});

describe('catalog', () => {
  it('lists the 17 Collection entries in the original order', () => {
    expect(Object.keys(SHAPES)).toEqual([
      'line-3', 'line-4', 'line-5', 'l-shape', 't-shape', 'square', 'j-shape', 's-shape', 'plus',
      'c-shape', 'C-shape', 'u-shape', 'U-shape', 'bridge', 'trifecta', 'panel-clear', 'blob',
    ]);
    for (const s of Object.values(SHAPES)) expect(Object.keys(s).sort()).toEqual(['description', 'icon', 'name']);
  });

  it('has a catalog entry for every pattern', () => {
    for (const name of Object.keys(PATTERNS)) expect(SHAPES).toHaveProperty(name);
  });
});

describe('classifyShape rules', () => {
  const reachable = new Map(); // shape name -> polyominoes classified as it
  for (const poly of POLYOMINOES) {
    const name = classifyShape(onFace('floor', poly));
    if (!reachable.has(name)) reachable.set(name, []);
    reachable.get(name).push(poly);
  }

  it.each(Object.keys(PATTERNS).filter((n) => !['u-shape', 'U-shape'].includes(n)))(
    '%s is recognized in all 4 rotations, on every face', (name) => {
      let cells = normalize(PATTERNS[name]);
      for (let r = 0; r < 4; r++) {
        for (const plane of PLANES) expect(classifyShape(onFace(plane, cells, 1, 0)), `rotation ${r}, ${plane}`).toBe(name);
        cells = rotate(cells);
      }
    });

  it('u-shape and U-shape can never be classified: c-shape and C-shape match them first (prototype quirk)', () => {
    expect(classifyShape(onFace('floor', PATTERNS['u-shape']))).toBe('c-shape');
    expect(classifyShape(onFace('floor', PATTERNS['U-shape']))).toBe('C-shape');
    expect(reachable.has('u-shape')).toBe(false);
    expect(reachable.has('U-shape')).toBe(false);
  });

  it('mirror images are distinct shapes: L and J', () => {
    expect(classifyShape(onFace('floor', mirror(PATTERNS['l-shape'])))).toBe('j-shape');
  });

  it('the mirror image of the S (a Z) is not recognized (prototype quirk)', () => {
    const z = mirror(PATTERNS['s-shape']);
    for (let r = 0, cells = z; r < 4; r++, cells = rotate(cells)) {
      expect(classifyShape(onFace('floor', cells))).toBe(null);
    }
  });

  it('a group on two faces is a bridge, on three a trifecta, whatever its shape', () => {
    const l = place.left([0, 0]), f = place.floor([0, 0]), r = place.right([0, 0]);
    expect(classifyShape([l, f])).toBe('bridge');
    expect(classifyShape([l, place.left([1, 0]), f, place.floor([0, 1])])).toBe('bridge');
    expect(classifyShape([l, r, f])).toBe('trifecta');
  });

  it('unlisted groups of 6+ cells are blobs; smaller ones are not recorded (null)', () => {
    for (const [name, polys] of reachable) {
      if (name === 'blob') expect(polys.every((p) => p.length >= 6)).toBe(true);
      if (name === null) expect(polys.every((p) => p.length <= 5)).toBe(true);
    }
    expect(classifyShape(onFace('floor', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1]]))).toBe('blob');
    expect(classifyShape(onFace('floor', [[0, 0], [1, 0], [0, 1]]))).toBe(null); // corner of 3
  });

  it('only these shapes can come out of classifyShape for a single face', () => {
    expect(new Set(reachable.keys())).toEqual(new Set([
      ...Object.keys(PATTERNS).filter((n) => !['u-shape', 'U-shape'].includes(n)), 'blob', null,
    ]));
  });

  it('reads each face in its own 2D coordinates', () => {
    expect(getLocal2D({ plane: 'floor', gridX: 1, gridY: -1, gridZ: 2 })).toEqual([1, 2]);
    expect(getLocal2D({ plane: 'left', gridX: -1, gridY: 3, gridZ: 4 })).toEqual([4, 3]);
    expect(getLocal2D({ plane: 'right', gridX: 2, gridY: 0, gridZ: -1 })).toEqual([2, 0]);
  });
});
