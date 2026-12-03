import { describe, it, expect } from 'vitest';
import { GRID_SIZE, SCORE } from '../../src/config.js';
import { LogicalCube, Vec3 } from '../../src/core/cube.js';
import { chainPoints, clearedPanels, cornerBonus, isCornerCube, roundBonuses } from '../../src/core/scoring.js';

/** A cube at face cell (a, b): left (y, z), right (y, x), floor (x, z). matchPhase 1 = matched. */
function cube(plane, a, b, matchPhase = 1, colorKey = 'red') {
  const [gx, gy, gz] = plane === 'left' ? [-1, a, b] : plane === 'right' ? [b, a, -1] : [a, -1, b];
  const c = new LogicalCube(gx, gy, gz, plane, colorKey, new Vec3());
  c.matchPhase = matchPhase;
  return c;
}
const FACES = ['left', 'right', 'floor'];
const face = (plane, matchPhase = 0) => {
  const cubes = [];
  for (let a = 0; a < GRID_SIZE; a++) for (let b = 0; b < GRID_SIZE; b++) cubes.push(cube(plane, a, b, matchPhase));
  return cubes;
};
const corners = () => FACES.map((p) => cube(p, 0, 0));
const noSwap = { cube1: null, cube2: null };

describe('chainPoints', () => {
  it('is cubes cleared in the turn times the number of rounds', () => {
    expect(chainPoints(15, 3)).toBe(45);
    expect(chainPoints(4, 1)).toBe(4);
    expect(chainPoints(0, 0)).toBe(0);
  });
});

describe('isCornerCube', () => {
  it('is true for exactly one cell per face: the one touching the shared corner', () => {
    const all = FACES.flatMap((p) => face(p));
    const hits = all.filter(isCornerCube);
    expect(hits.map((c) => [c.plane, c.gridX, c.gridY, c.gridZ])).toEqual([
      ['left', -1, 0, 0], ['right', 0, 0, -1], ['floor', 0, -1, 0],
    ]);
  });
});

describe('cornerBonus', () => {
  it('is Boxed In when all three corner cubes are matched', () => {
    expect(cornerBonus(corners())).toBe('boxedIn');
    expect(cornerBonus([...corners(), cube('left', 3, 3)])).toBe('boxedIn');
  });
  it('is Triple Threat when the matches touch all three faces but miss a corner cube', () => {
    expect(cornerBonus([cube('left', 1, 1), cube('right', 2, 2), cube('floor', 4, 4)])).toBe('tripleThreat');
    expect(cornerBonus([cube('left', 0, 0), cube('right', 0, 0), cube('floor', 0, 1)])).toBe('tripleThreat');
  });
  it('is nothing when the matches touch only one or two faces', () => {
    expect(cornerBonus([])).toBeNull();
    expect(cornerBonus([cube('left', 0, 0), cube('right', 0, 0)])).toBeNull();
    expect(cornerBonus(face('floor', 1))).toBeNull();
  });
});

describe('clearedPanels', () => {
  it('lists every face whose 25 cubes were all matched, in left, right, floor order', () => {
    const board = [...face('floor', 1), ...face('left', 1), ...face('right', 0)];
    const matched = board.filter((c) => c.matchPhase > 0);
    expect(clearedPanels(board, matched)).toEqual(['left', 'floor']);
  });
  it('needs every cell of the face: 24 of 25 is not a panel clear', () => {
    const board = face('left', 1);
    board[7].matchPhase = 0;
    expect(clearedPanels(board, board.filter((c) => c.matchPhase > 0))).toEqual([]);
  });
  it('needs a full face on the board, not just all of the cubes that are there', () => {
    const board = face('left', 1).slice(1);
    expect(clearedPanels(board, board)).toEqual([]);
  });
});

describe('roundBonuses', () => {
  const swapped = (a, b) => ({ cube1: a, cube2: b });

  it('awards every bonus a round earns, in the original order', () => {
    // A whole left face plus the other two corner cubes: Boxed In, the swap's two cubes
    // matched, 10 line clears and a panel clear.
    const left = face('left', 1);
    const cubes = [...left, cube('right', 0, 0), cube('floor', 0, 0)];
    const bonuses = roundBonuses({ cubes, matched: cubes, comboLevel: 1, swapped: swapped(left[3], left[9]), interacted: true });
    expect(bonuses).toEqual([
      { type: 'boxedIn', points: SCORE.boxedIn },
      { type: 'smartMove', points: SCORE.smartMove },
      { type: 'lineClear', points: 10 * SCORE.perLineClear, count: 10 },
      { type: 'panelClear', points: SCORE.panelClear, face: 'left' },
    ]);
  });

  it('awards nothing before the first click (2.5: the original still awarded Boxed In and Triple Threat)', () => {
    const left = face('left', 1);
    const cubes = [...left, cube('right', 0, 0), cube('floor', 0, 0)];
    const round = { cubes, matched: cubes, comboLevel: 1, swapped: swapped(left[0], left[1]) };
    expect(roundBonuses({ ...round, interacted: true }).map((b) => b.type))
      .toEqual(['boxedIn', 'smartMove', 'lineClear', 'panelClear']);
    expect(roundBonuses({ ...round, interacted: false })).toEqual([]);
    const tripleThreat = [cube('left', 2, 2), cube('right', 2, 2), cube('floor', 2, 2)];
    expect(roundBonuses({ cubes: tripleThreat, matched: tripleThreat, comboLevel: 1, swapped: noSwap, interacted: true }))
      .toEqual([{ type: 'tripleThreat', points: SCORE.tripleThreat }]);
    expect(roundBonuses({ cubes: tripleThreat, matched: tripleThreat, comboLevel: 1, swapped: noSwap, interacted: false }))
      .toEqual([]);
  });

  it('awards Smart Move only in the first round, and only if both swapped cubes matched', () => {
    const a = cube('left', 2, 2), b = cube('left', 2, 3), idle = cube('left', 4, 4, 0);
    const smart = (opts) => roundBonuses({ cubes: [a, b, idle], matched: [a, b], comboLevel: 1, swapped: swapped(a, b), interacted: true, ...opts })
      .some((x) => x.type === 'smartMove');
    expect(smart({})).toBe(true);
    expect(smart({ comboLevel: 2 })).toBe(false);
    expect(smart({ swapped: swapped(a, idle) })).toBe(false);
    expect(smart({ swapped: noSwap })).toBe(false);
  });

  it('scores each full row or column on a face', () => {
    const row = [0, 1, 2, 3, 4].map((b) => cube('right', 2, b));
    const col = [0, 1, 2, 3, 4].filter((a) => a !== 2).map((a) => cube('right', a, 1));
    const bonuses = roundBonuses({ cubes: [...row, ...col], matched: [...row, ...col], comboLevel: 2, swapped: noSwap, interacted: true });
    expect(bonuses).toEqual([{ type: 'lineClear', points: 2 * SCORE.perLineClear, count: 2 }]);
  });

  it('awards nothing for an ordinary match', () => {
    const m = [cube('floor', 1, 1), cube('floor', 1, 2), cube('floor', 1, 3)];
    expect(roundBonuses({ cubes: m, matched: m, comboLevel: 1, swapped: noSwap, interacted: true })).toEqual([]);
  });
});
