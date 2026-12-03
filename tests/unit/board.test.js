import { describe, it, expect } from 'vitest';
import { Vector3 } from 'three';
import { COLOR_KEYS, GRID_SIZE, OFFSET, SPACING, SPAWN_INDEX, WALL_POS } from '../../src/config.js';
import { Board } from '../../src/core/board.js';
import { Vec3 } from '../../src/core/cube.js';
import { findMatches } from '../../src/core/matching.js';
import { mulberry32, shuffle } from '../../src/core/rng.js';

const newBoard = (colorCount = 6, minMatchSize = 4, seed = 1000) => {
  const board = new Board({ colorKeys: COLOR_KEYS.slice(0, colorCount), minMatchSize });
  board.reset(seed);
  return board;
};
const world = (i) => i * SPACING + OFFSET;
const cellsOf = (board, plane) => board.cubes.filter((c) => c.plane === plane);

describe('Vec3', () => {
  it('does the same arithmetic as THREE.Vector3', () => {
    const rng = mulberry32(3);
    const r = () => (rng() - 0.5) * 20;
    for (let i = 0; i < 1000; i++) {
      const [ax, ay, az, bx, by, bz, t] = [r(), r(), r(), r(), r(), r(), rng()];
      const ours = new Vec3(ax, ay, az).lerp(new Vec3(bx, by, bz), t);
      const theirs = new Vector3(ax, ay, az).lerp(new Vector3(bx, by, bz), t);
      expect([ours.x, ours.y, ours.z]).toEqual([theirs.x, theirs.y, theirs.z]);
      expect(new Vec3(ax, ay, az).distanceTo(new Vec3(bx, by, bz))).toBe(new Vector3(ax, ay, az).distanceTo(new Vector3(bx, by, bz)));
      const c = new Vec3(ax, ay, az).clone();
      expect(c).not.toBe(ours);
      expect(new Vector3().copy(c)).toEqual(new Vector3(ax, ay, az)); // three.js can read a Vec3
    }
  });
});

describe('reset', () => {
  it('fills every cell of all three faces exactly once, at the right world position', () => {
    const board = newBoard();
    expect(board.cubes).toHaveLength(75);
    for (const [plane, fixed] of [['left', 'gridX'], ['right', 'gridZ'], ['floor', 'gridY']]) {
      const cubes = cellsOf(board, plane);
      expect(cubes).toHaveLength(25);
      expect(new Set(cubes.map((c) => `${c.gridX},${c.gridY},${c.gridZ}`)).size).toBe(25);
      for (const c of cubes) {
        expect(c[fixed]).toBe(-1);
        const w = ['gridX', 'gridY', 'gridZ'].map((k) => (c[k] === -1 ? WALL_POS : world(c[k])));
        expect([c.targetPos.x, c.targetPos.y, c.targetPos.z]).toEqual(w);
        expect(c.position).toEqual(c.targetPos);
      }
    }
  });

  it('leaves no matches, for every color count and match size', () => {
    for (const colors of [5, 6, 7, 8]) for (const min of [3, 4, 5]) {
      expect(newBoard(colors, min, colors * 10 + min).findMatches()).toEqual([]);
    }
  });

  it('is deterministic per seed and reseeds the RNG', () => {
    const a = newBoard(6, 4, 77), b = newBoard(6, 4, 77), c = newBoard(6, 4, 78);
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.rng.getState()).toBe(b.rng.getState());
    expect(a.snapshot()).not.toEqual(c.snapshot());
    expect(a.seed).toBe(77);
  });

  it('uses only the first colorCount colors', () => {
    expect(new Set(newBoard(5).snapshot())).toEqual(new Set(COLOR_KEYS.slice(0, 5)));
  });
});

describe('swap', () => {
  it('exchanges cells, faces and targets but keeps colors and drawn positions', () => {
    const board = newBoard();
    const a = board.find({ plane: 'left', gx: -1, gy: 0, gz: 0 });
    const b = board.find({ plane: 'floor', gx: 0, gy: -1, gz: 0 });
    const [aColor, bColor, aPos, bTarget] = [a.colorKey, b.colorKey, a.position.clone(), b.targetPos.clone()];
    board.swap(a, b);
    expect([a.plane, a.gridX, a.gridY, a.gridZ]).toEqual(['floor', 0, -1, 0]);
    expect([b.plane, b.gridX, b.gridY, b.gridZ]).toEqual(['left', -1, 0, 0]);
    expect(a.targetPos).toEqual(bTarget);
    expect(a.position).toEqual(aPos); // the renderer animates it toward targetPos
    expect([a.colorKey, b.colorKey]).toEqual([aColor, bColor]);
    expect(board.find({ plane: 'floor', gx: 0, gy: -1, gz: 0 })).toBe(a);
  });
});

describe('gravity and refill', () => {
  it('compacts each row toward index 0 and refills from the far end', () => {
    const board = newBoard();
    // Remove two cubes from left-wall row y=2 (z=1 and z=3) and one floor strip cube (x=4, z=0).
    const gone = [board.find({ plane: 'left', gx: -1, gy: 2, gz: 1 }), board.find({ plane: 'left', gx: -1, gy: 2, gz: 3 }),
      board.find({ plane: 'floor', gx: 4, gy: -1, gz: 0 })];
    const survivors = board.leftWallRows[2].filter((c) => !gone.includes(c));
    board.cubes = board.cubes.filter((c) => !gone.includes(c));
    const before = board.cubes.length;
    board.updateRowArrays();
    board.applyGravity();

    expect(board.cubes).toHaveLength(before + 3);
    // Survivors keep their order and slide down to z = 0, 1, 2.
    expect(survivors.map((c) => c.gridZ)).toEqual([0, 1, 2]);
    expect(survivors.map((c) => c.targetPos.z)).toEqual([0, 1, 2].map(world));
    // New cubes take z = 3, 4, start at SPAWN_INDEX and slide in.
    const fresh = board.leftWallRows[2].slice(3);
    expect(fresh.map((c) => c.gridZ)).toEqual([3, 4]);
    for (const c of fresh) {
      expect(c.position.z).toBe(world(SPAWN_INDEX));
      expect(c.targetPos.z).toBe(world(c.gridZ));
      expect(board.rules.colorKeys).toContain(c.colorKey);
    }
    for (const rows of [board.leftWallRows, board.rightWallRows, board.floorStrips]) {
      for (const row of rows) expect(row).toHaveLength(GRID_SIZE);
    }
  });

  it('picks each refill\'s smart color for its final cell, with the wall\'s fixed coordinate -1 (2.5)', () => {
    const board = newBoard();
    const rnd = mulberry32(7);
    const gone = board.cubes.filter(() => rnd() < 0.3);
    board.cubes = board.cubes.filter((c) => !gone.includes(c));
    board.updateRowArrays();
    const asked = [];
    const pick = board.pickSmartColor.bind(board);
    board.pickSmartColor = (plane, gx, gy, gz) => { asked.push([plane, gx, gy, gz]); return pick(plane, gx, gy, gz); };
    const before = new Set(board.cubes);
    board.applyGravity();
    const fresh = board.cubes.filter((c) => !before.has(c));
    expect(fresh).toHaveLength(gone.length);
    expect(asked).toEqual(fresh.map((c) => [c.plane, c.gridX, c.gridY, c.gridZ]));
  });

  it('a smart refill avoids a match with neighbors on its own wall (0.9 only saw neighbors across an edge)', () => {
    // Every refill draw is 0: the odds draw always takes the smart path, and the shuffle always
    // puts the same color first. Give that color two neighbors of the refill's cell on the left wall.
    const board = newBoard(4, 3);
    const first = shuffle(board.rules.colorKeys, () => 0)[0];
    const at = (gy, gz) => board.find({ plane: 'left', gx: -1, gy, gz });
    at(2, 3).colorKey = first;
    at(1, 4).colorKey = first;
    at(3, 4).colorKey = board.rules.colorKeys.find((k) => k !== first);
    board.cubes = board.cubes.filter((c) => c !== at(2, 4));
    board.updateRowArrays();
    board.random = () => 0;
    // What 0.9's refill asked for (fixed coordinate 0): no neighbors seen, so `first` is fine.
    expect(board.pickSmartColor('left', 0, 2, 4)).toBe(first);
    board.applyGravity();
    const refill = at(2, 4);
    expect(refill.colorKey).not.toBe(first);
  });

  it('settle returns the number of rounds that had matches and leaves none', () => {
    const board = newBoard(5, 3, 5);
    for (const c of board.cubes) c.colorKey = 'red'; // everything matches
    const rounds = board.settle();
    expect(rounds).toBeGreaterThan(0);
    expect(board.findMatches()).toEqual([]);
    expect(board.cubes).toHaveLength(75);
  });
});

describe('snapshot / restore', () => {
  it('round-trips a board, and restored cubes sit at their targets', () => {
    const board = newBoard(8, 3, 9);
    const snap = board.snapshot();
    const other = newBoard(8, 3, 10);
    other.restoreSnapshot(snap);
    expect(other.snapshot()).toEqual(snap);
    expect(other.cubes.every((c) => c.position.x === c.targetPos.x && c.position.z === c.targetPos.z)).toBe(true);
    expect(findMatches(other.cubes, 3)).toEqual([]);
  });

  it('leaves empty cells empty', () => {
    const board = newBoard();
    const snap = board.snapshot();
    snap[0] = null; snap[74] = null;
    board.restoreSnapshot(snap);
    expect(board.cubes).toHaveLength(73);
    expect(board.snapshot()).toEqual(snap);
  });
});

describe('rules are read live', () => {
  it('a change to minMatchSize applies to the next findMatches', () => {
    const rules = { colorKeys: COLOR_KEYS.slice(0, 6), minMatchSize: 5 };
    const board = new Board(rules);
    board.reset(1);
    for (const c of board.cubes) c.colorKey = 'gray';
    for (const c of board.cubes.filter((c) => c.plane === 'floor')) c.colorKey = c.gridX === 0 && c.gridZ < 3 ? 'red' : 'gray';
    const reds = () => board.findMatches().filter((g) => g[0].colorKey === 'red');
    expect(reds()).toHaveLength(0);
    rules.minMatchSize = 3;
    expect(reds()).toHaveLength(1);
  });
});
