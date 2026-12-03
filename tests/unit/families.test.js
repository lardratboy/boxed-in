import { describe, it, expect } from 'vitest';
import { GRID_SIZE } from '../../src/config.js';
import { areNeighbors } from '../../src/core/adjacency.js';
import { SQUARE_SYMMETRIES, canonicalSignature, cellsToSig, orientationBits, parseSig } from '../../src/core/polyomino.js';
import {
  BITS, CORNER_SYMMETRIES, FAMILY_NAMES, SHAPES_0_9_FAMILIES, completionScore, completions, cornerForm, crossedEdges,
  familyName, familySize, findBits, groupForm, isCornerFamily, popcount, unfold, wallFrame,
} from '../../src/core/families.js';
import { FIXED_COUNTS, FREE_COUNTS, extent, mirror, polyominoes } from './polyominoes.js';
import { loadOriginalClass, memoryStorage } from './original-source.js';

const N = GRID_SIZE;
const WALLS = ['left', 'right', 'floor'];
const POLYS = polyominoes(7);
const FITS = POLYS.filter((p) => Math.max(...extent(p)) <= N);

/** A board cell from its [gridX, gridY, gridZ]; the wall is the coordinate that is -1. */
const cube = ([x, y, z], colorKey = 'red') => ({
  plane: x === -1 ? 'left' : z === -1 ? 'right' : 'floor', gridX: x, gridY: y, gridZ: z, colorKey,
});
const left = (y, z) => cube([-1, y, z]);
const right = (x, y) => cube([x, y, -1]);
const floor = (x, z) => cube([x, -1, z]);
const ALL_CELLS = [
  ...Array.from({ length: N * N }, (_, i) => left(Math.floor(i / N), i % N)),
  ...Array.from({ length: N * N }, (_, i) => right(Math.floor(i / N), i % N)),
  ...Array.from({ length: N * N }, (_, i) => floor(Math.floor(i / N), i % N)),
];

/**
 * Put a flat shape, given as [h, v] cells (h right, v up), onto a wall in that wall's
 * reading frame, shifted by (dh, dv) within the wall. The inverse of wallFrame.
 */
function onWall(plane, cells, dh = 0, dv = 0) {
  return cells.map(([x, y]) => {
    const h = x + dh, v = y + dv;
    if (plane === 'left') return left(v, N - 1 - h);
    if (plane === 'right') return right(h, v);
    return floor(h, N - 1 - v);
  });
}
/** The [row, col] cells a player reads from [h, v] cells (rows grow downward). */
const readAs = (cells) => cells.map(([h, v]) => [-v, h]);

describe('free polyominoes (core/polyomino.js)', () => {
  const families = new Map();
  for (const p of POLYS) {
    const sig = canonicalSignature(p);
    if (!families.has(sig)) families.set(sig, []);
    families.get(sig).push(p);
  }

  it('group every fixed polyomino of up to 7 cells into the known free polyominoes', () => {
    const sizes = [1, 2, 3, 4, 5, 6, 7];
    expect(sizes.map((n) => POLYS.filter((p) => p.length === n).length)).toEqual(FIXED_COUNTS);
    expect(sizes.map((n) => [...families.keys()].filter((s) => familySize(s) === n).length)).toEqual(FREE_COUNTS);
  });

  it('a family is exactly the rotations and reflections of any of its members', () => {
    for (const [sig, members] of families) {
      const images = new Set(SQUARE_SYMMETRIES.map((t) => cellsToSig(members[0].map(t))));
      expect(new Set(members.map(cellsToSig)), sig).toEqual(images);
    }
  });

  it('the canonical signature is the smallest member signature, and a member itself', () => {
    for (const [sig, members] of families) {
      const sigs = members.map(cellsToSig).sort();
      expect(sig).toBe(sigs[0]);
      expect(canonicalSignature(parseSig(sig))).toBe(sig);
    }
  });

  it('a shape and its mirror image are one family: S and Z, L and J', () => {
    const s = [[1, 0], [2, 0], [0, 1], [1, 1]], l = [[0, 0], [1, 0], [2, 0], [2, 1]];
    expect(canonicalSignature(mirror(s))).toBe(canonicalSignature(s));
    expect(canonicalSignature(mirror(l))).toBe(canonicalSignature(l));
  });

  it('the members of a family split the 8 orientation bits between them', () => {
    for (const [sig, members] of families) {
      let union = 0;
      for (const m of members) {
        const bits = orientationBits(m);
        expect(bits & union, `${sig}: members overlap`).toBe(0);
        expect(popcount(bits) * members.length, sig).toBe(8);
        union |= bits;
      }
      expect(union, sig).toBe(0xFF);
    }
  });

  it('bit i means transform i of the canonical form', () => {
    for (const sig of families.keys()) {
      const canon = parseSig(sig);
      SQUARE_SYMMETRIES.forEach((t, i) => expect(orientationBits(canon.map(t)) & (1 << i), `${sig} #${i}`).not.toBe(0));
    }
  });

  it('a square is every orientation at once; a line is one of two', () => {
    expect(orientationBits([[0, 0], [0, 1], [1, 0], [1, 1]])).toBe(0xFF);
    expect(popcount(orientationBits([[0, 0], [0, 1], [0, 2]]))).toBe(4);
    expect(orientationBits([[0, 0], [0, 1], [0, 2]]) | orientationBits([[0, 0], [1, 0], [2, 0]])).toBe(0xFF);
  });
});

describe('a group on one wall', () => {
  it('is the family of its flat shape, found on that wall, in the orientation the player reads', () => {
    let checked = 0;
    for (const poly of FITS.filter((p) => p.length >= 2)) {
      const [w, h] = extent(poly);
      const expected = { sig: canonicalSignature(poly), orientation: orientationBits(readAs(poly)), size: poly.length };
      for (const plane of WALLS) {
        for (let dh = 0; dh + w <= N; dh += 2) for (let dv = 0; dv + h <= N; dv += 2) {
          expect(groupForm(onWall(plane, poly, dh, dv)), `${plane} ${JSON.stringify(poly)}`).toEqual({ ...expected, place: plane });
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(2000);
  });

  it('reads the walls as the player sees them: up is up on the walls, the floor hangs below the right wall', () => {
    expect(wallFrame(left(3, 0))).toEqual([-1, 3]); // the left wall's column by the corner is on its right
    expect(wallFrame(left(3, 4))).toEqual([-5, 3]);
    expect(wallFrame(right(0, 3))).toEqual([0, 3]); // the right wall's column by the corner is on its left
    expect(wallFrame(floor(2, 0))).toEqual([2, -1]); // the floor's row by the right wall is its top row
    expect(wallFrame(floor(2, 4))).toEqual([2, -5]);
  });
});

/** Random connected groups on the board, grown from cells near the corner so they cross edges. */
function randomGroups(count, seed = 11) {
  let s = seed;
  const rand = (n) => { s = (s * 1103515245 + 12345) % 2 ** 31; return s % n; };
  const near = ALL_CELLS.filter((c) => c.gridX + c.gridY + c.gridZ <= 1);
  const groups = [];
  for (let i = 0; i < count; i++) {
    const group = [near[rand(near.length)]];
    const size = 2 + rand(11);
    while (group.length < size) {
      const frontier = ALL_CELLS.filter((c) => !group.includes(c) && group.some((g) => areNeighbors(g, c)));
      group.push(frontier[rand(frontier.length)]);
    }
    groups.push(group);
  }
  return groups;
}

describe('a group across the edges where walls meet', () => {
  const groups = randomGroups(3000);
  const flat = groups.filter((g) => crossedEdges(g).size < 3);

  it('random groups cover every combination of crossed edges', () => {
    const combos = new Set(groups.map((g) => [...crossedEdges(g)].sort().join('+')));
    expect(combos).toEqual(new Set(['', 'floor/left', 'floor/right', 'left/right', 'floor/left+floor/right',
      'floor/left+left/right', 'floor/right+left/right', 'floor/left+floor/right+left/right']));
  });

  it('unfolds flat with the same neighbors it has on the board, no more and no fewer', () => {
    for (const g of flat) {
      const pts = unfold(g, crossedEdges(g));
      expect(new Set(pts.map(String)).size, 'cells stay distinct').toBe(g.length);
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
        const touching = Math.abs(pts[i][0] - pts[j][0]) + Math.abs(pts[i][1] - pts[j][1]) === 1;
        expect(touching, `${JSON.stringify(g[i])} ${JSON.stringify(g[j])}`).toBe(areNeighbors(g[i], g[j]));
      }
    }
  });

  it('is the family of its unfolded shape, found folded', () => {
    for (const g of flat) {
      const cells = readAs(unfold(g, crossedEdges(g)));
      const multiWall = new Set(g.map((c) => c.plane)).size > 1;
      expect(groupForm(g)).toEqual({
        sig: canonicalSignature(cells), orientation: orientationBits(cells), size: g.length,
        place: multiWall ? 'folded' : g[0].plane,
      });
    }
  });

  it('an L folded over any edge is the L-Shape family', () => {
    const L = [...FAMILY_NAMES].find(([, n]) => n === 'L-Shape')[0];
    expect(groupForm([left(1, 2), left(0, 2), floor(0, 2), floor(0, 1)]).sig).toBe(L);
    expect(groupForm([left(1, 0), right(0, 1), right(1, 1), right(1, 0)]).sig).toBe(L);
    expect(groupForm([right(1, 1), right(1, 0), floor(1, 0), floor(2, 0)]).sig).toBe(L);
  });

  it('keeps the orientation across the left/right and right/floor edges', () => {
    const across = groupForm([left(2, 1), left(2, 0), right(0, 2), right(1, 2)]);
    expect(across.place).toBe('folded');
    expect(across.orientation).toBe(groupForm([right(0, 2), right(1, 2), right(2, 2), right(3, 2)]).orientation);
    const down = groupForm([right(2, 1), right(2, 0), floor(2, 0)]);
    expect(down.orientation).toBe(groupForm([right(2, 0), right(2, 1), right(2, 2)]).orientation);
  });

  it('turns one side of the left/floor edge: here the floor, as the group also crosses left/right', () => {
    const g = [floor(0, 1), left(0, 1), left(1, 1), left(1, 0), right(0, 1)];
    expect([...crossedEdges(g)].sort()).toEqual(['floor/left', 'left/right']);
    expect(unfold(g, crossedEdges(g))).toEqual([[-2, -1], [-2, 0], [-2, 1], [-1, 1], [0, 1]]);
    expect(familyName(groupForm(g).sig)).toBe('V-Pentomino');
  });
});

describe('a group that wraps the corner', () => {
  const groups = randomGroups(3000, 23).filter((g) => crossedEdges(g).size === 3);
  const permuted = (g, p) => g.map((c) => cube(p.map((i) => [c.gridX, c.gridY, c.gridZ][i])));

  it('is a corner family, keyed in corner coordinates', () => {
    expect(groups.length).toBeGreaterThan(100);
    for (const g of groups) {
      const form = groupForm(g);
      expect(isCornerFamily(form.sig)).toBe(true);
      expect(form.place).toBe('folded');
      expect(familySize(form.sig)).toBe(g.length);
    }
  });

  it('is the same family under each of the 6 symmetries, which split the 6 orientation bits', () => {
    for (const g of groups) {
      const forms = CORNER_SYMMETRIES.map((p) => groupForm(permuted(g, p)));
      expect(new Set(forms.map((f) => f.sig)).size).toBe(1);
      const distinct = new Set(CORNER_SYMMETRIES.map((p) => cornerForm(permuted(g, p)).orientation));
      expect([...distinct].reduce((a, b) => a | b, 0)).toBe(0x3F);
      for (const f of forms) expect(popcount(f.orientation) * distinct.size).toBe(6);
    }
  });

  it('the three corner cubes are one symmetric corner family', () => {
    const form = groupForm([left(0, 0), right(0, 0), floor(0, 0)]);
    expect(form).toEqual({ sig: 'c:-1,0,0|0,-1,0|0,0,-1', orientation: 0x3F, place: 'folded', size: 3 });
    expect(familyName(form.sig)).toBe('3-cube corner');
  });

  it('flat groups are never corner families', () => {
    for (const poly of FITS) expect(isCornerFamily(groupForm(onWall('floor', poly)).sig)).toBe(false);
  });
});

describe('bits and completions', () => {
  const L = [...FAMILY_NAMES].find(([, n]) => n === 'L-Shape')[0];
  const corner = 'c:-1,0,0|0,-1,0|0,0,-1';
  const bits = (colors, orientations, places) => (colors | (orientations << BITS.orientation) | (places << BITS.place)) >>> 0;

  it('pack colors, orientations and places into one number', () => {
    expect(findBits({ orientation: 0b101, place: 'floor' }, 2)).toBe((1 << 2) | (0b101 << 8) | (1 << 18));
    expect(findBits({ orientation: 0xFF, place: 'folded' }, 7)).toBe(((1 << 7) | (0xFF << 8) | (1 << 19)) >>> 0);
    expect(findBits({ orientation: 1, place: 'left' }, -1)).toBe((1 << 8) | (1 << 16));
  });

  it('rainbow: every color in play, whatever else was found', () => {
    expect(completions(L, bits(0b11111, 0, 0), [0, 1, 2, 3, 4]).rainbow).toBe(true);
    expect(completions(L, bits(0b11111, 0, 0), [0, 1, 2, 3, 4, 5]).rainbow).toBe(false);
    expect(completions(L, bits(0b11111111, 0, 0), [0, 1, 2, 3, 4]).rainbow).toBe(true);
    expect(completions(L, bits(0b11111, 0, 0), [4, 3, 2, 1, 7]).rainbow).toBe(false);
  });

  it('orientations: all 8 flat, all 6 at the corner', () => {
    expect(completions(L, bits(0, 0x7F, 0), [0]).orientations).toBe(false);
    expect(completions(L, bits(0, 0xFF, 0), [0]).orientations).toBe(true);
    expect(completions(corner, bits(0, 0x3F, 0), [0]).orientations).toBe(true);
  });

  it('walls: the left wall, the right wall and the floor; folding does not count, and corner families never complete it', () => {
    expect(completions(L, bits(0, 0, 0b0111), [0]).walls).toBe(true);
    expect(completions(L, bits(0, 0, 0b1011), [0]).walls).toBe(false);
    expect(completions(corner, bits(0, 0, 0b1111), [0]).walls).toBe(false);
  });

  it('completion score runs from 0 to 1', () => {
    expect(completionScore(L, 0, [0, 1, 2, 3, 4])).toBe(0);
    expect(completionScore(L, bits(0b11111, 0xFF, 0b111), [0, 1, 2, 3, 4])).toBe(1);
    expect(completionScore(corner, bits(0b11111, 0x3F, 0b1000), [0, 1, 2, 3, 4])).toBe(1);
    expect(completionScore(L, bits(0b1, 0x0F, 0b1), [0, 1, 2, 3, 4])).toBeCloseTo((1 / 5 + 4 / 8 + 1 / 3) / 3);
  });
});

describe('names', () => {
  it('every family of 3 to 5 cells has a name, and no two share one', () => {
    const small = new Set(POLYS.filter((p) => p.length >= 3 && p.length <= 5).map(canonicalSignature));
    for (const sig of small) expect(FAMILY_NAMES.has(sig), sig).toBe(true);
    expect(new Set(FAMILY_NAMES.values()).size).toBe(FAMILY_NAMES.size);
    expect(FAMILY_NAMES.size).toBe(small.size + 1); // plus the 7-cell Big U
  });

  it('other families are named by size', () => {
    expect(familyName('0,0|0,1|0,2|0,3|0,4|1,0')).toBe('6-cube shape');
  });
});

describe('the 0.9 Collection shapes map to families', () => {
  const GoalsManager = loadOriginalClass('GoalsManager', { localStorage: memoryStorage(), soundManager: {}, document: undefined });
  const original = new GoalsManager();

  it("so that whatever 0.9's classifyShape named a shape, its family is the one it maps to", () => {
    const hit = new Set();
    for (const poly of FITS) {
      const cubes = onWall('floor', poly);
      const key = original.classifyShape(cubes);
      if (!(key in SHAPES_0_9_FAMILIES)) continue;
      expect(groupForm(cubes).sig, `${key} ${JSON.stringify(poly)}`).toBe(SHAPES_0_9_FAMILIES[key]);
      hit.add(key);
    }
    // u-shape and U-shape were unreachable in 0.9: they are the c-shape's and C-shape's families.
    expect([...hit].sort()).toEqual(Object.keys(SHAPES_0_9_FAMILIES).filter((k) => !/^[uU]-shape$/.test(k)).sort());
    expect(SHAPES_0_9_FAMILIES['u-shape']).toBe(SHAPES_0_9_FAMILIES['c-shape']);
    expect(SHAPES_0_9_FAMILIES['U-shape']).toBe(SHAPES_0_9_FAMILIES['C-shape']);
  });

  it('the L and the J (and the c and the u) become one family each', () => {
    expect(SHAPES_0_9_FAMILIES['l-shape']).toBe(SHAPES_0_9_FAMILIES['j-shape']);
    expect(familyName(SHAPES_0_9_FAMILIES['c-shape'])).toBe('U-Shape');
    expect(familyName(SHAPES_0_9_FAMILIES['C-shape'])).toBe('Big U');
  });
});
