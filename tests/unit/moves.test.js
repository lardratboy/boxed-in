import { describe, it, expect, vi, afterEach } from 'vitest';
import { COLOR_KEYS, OFFSET, RESHUFFLE_TRIES, SPACING, TIMING, WALL_POS } from '../../src/config.js';
import { canSwap } from '../../src/core/adjacency.js';
import { Board } from '../../src/core/board.js';
import { findMatches } from '../../src/core/matching.js';
import { CELLS, hasMatch, hasMatchingSwap, reshuffle } from '../../src/core/moves.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Emitter, EVENTS } from '../../src/game/events.js';
import { GameState } from '../../src/game/game-state.js';
import { Replay } from '../../src/game/replay.js';
import { Turn } from '../../src/game/turn.js';
import { manualClock } from './manual-clock.js';

/**
 * Stuck boards (2.15): a board is stuck when no legal swap makes a match, and then the game
 * reshuffles it, keeping every cube and its color.
 */

const MODES = ['neumann', 'moore', 'free'];
const rulesOf = (colorCount, minMatchSize, swapMode) => ({ colorKeys: COLOR_KEYS.slice(0, colorCount), minMatchSize, swapMode });
const at = (board, cell) => board.cubes.find((c) => c.plane === cell.plane
  && c.gridX === cell.gridX && c.gridY === cell.gridY && c.gridZ === cell.gridZ);
const sorted = (a) => [...a].sort();

/** Brute force: try every legal swap on the board itself and look for a match. */
function bruteHasMatchingSwap(board, minMatchSize, mode) {
  if (findMatches(board.cubes, minMatchSize).length) return true;
  const cubes = board.cubes;
  for (let i = 0; i < cubes.length; i++) {
    for (let j = i + 1; j < cubes.length; j++) {
      const a = cubes[i], b = cubes[j];
      if (a.colorKey === b.colorKey || !canSwap(mode, a, b)) continue;
      board.swap(a, b);
      const found = findMatches(cubes, minMatchSize).length > 0;
      board.swap(a, b);
      if (found) return true;
    }
  }
  return false;
}

/** A settled deal (no reshuffle) that is stuck under `rules.swapMode`: dealt under free swaps, then checked. */
function stuckSnapshot(rules, firstSeed = 1) {
  for (let seed = firstSeed; seed < firstSeed + 500; seed++) {
    const board = new Board({ ...rules, swapMode: 'free' });
    board.reset(seed);
    const snap = board.snapshot();
    if (!hasMatchingSwap(snap, rules.minMatchSize, rules.swapMode)) return snap;
  }
  throw new Error('no stuck deal found');
}

describe('CELLS', () => {
  it('lists the 75 cells once each, in the order of a board snapshot', () => {
    expect(CELLS).toHaveLength(75);
    expect(new Set(CELLS.map((c) => `${c.plane}${c.gridX},${c.gridY},${c.gridZ}`)).size).toBe(75);
    const board = new Board(rulesOf(8, 4, 'neumann'));
    board.reset(7);
    expect(CELLS.map((cell) => at(board, cell).colorKey)).toEqual(board.snapshot());
  });
});

describe('hasMatch and hasMatchingSwap', () => {
  it('hasMatch agrees with findMatches on random colorings', () => {
    const rng = mulberry32(11);
    for (let n = 0; n < 300; n++) {
      const minMatchSize = 3 + (n % 3);
      const board = new Board(rulesOf(5 + (n % 4), minMatchSize));
      board.reset(n);
      board.cubes.forEach((c) => { c.colorKey = COLOR_KEYS[Math.floor(rng() * (5 + (n % 4)))]; });
      expect(hasMatch(board.snapshot(), minMatchSize)).toBe(findMatches(board.cubes, minMatchSize).length > 0);
    }
  });

  it('agrees with trying every legal swap, for every swap mode, match size and color count', () => {
    let stuck = 0, total = 0;
    for (const mode of MODES) {
      for (const [colorCount, minMatchSize] of [[5, 3], [6, 4], [8, 4], [6, 5], [8, 5]]) {
        for (let seed = 1; seed <= 12; seed++) {
          const board = new Board(rulesOf(colorCount, minMatchSize, 'free'));
          board.reset(seed * 977);
          const expected = bruteHasMatchingSwap(board, minMatchSize, mode);
          expect(hasMatchingSwap(board.snapshot(), minMatchSize, mode), `${mode} ${minMatchSize} ${colorCount} ${seed}`).toBe(expected);
          total++; if (!expected) stuck++;
        }
      }
    }
    expect(stuck).toBeGreaterThan(10); // the comparison saw stuck boards as well as live ones
    expect(stuck).toBeLessThan(total);
  });

  it('counts swaps across the edges where walls meet', () => {
    // Four reds along the left wall's bottom row, and a fifth on the floor just across the edge
    // from the row's empty end: only the swap across the edge makes a line of five.
    const background = CELLS.map((_, i) => COLOR_KEYS[1 + (i % 7)]); // no red, and no two neighbors alike on a wall
    const cell = (plane, gx, gy, gz) => CELLS.findIndex((c) => c.plane === plane && c.gridX === gx && c.gridY === gy && c.gridZ === gz);
    const withReds = (floorRed) => {
      const colors = [...background];
      for (const z of [1, 2, 3, 4]) colors[cell('left', -1, 0, z)] = 'red';
      colors[floorRed] = 'red';
      return colors;
    };
    const acrossEdge = withReds(cell('floor', 0, -1, 0)); // next to left (y 0, z 0) across the left/floor edge
    const awayFromEdge = withReds(cell('floor', 2, -1, 2));
    for (const colors of [acrossEdge, awayFromEdge]) expect(hasMatch(colors, 5)).toBe(false);
    expect(hasMatchingSwap(acrossEdge, 5, 'neumann')).toBe(true);
    expect(hasMatchingSwap(awayFromEdge, 5, 'neumann')).toBe(false);
  });

  it('a board that already has a match is never stuck', () => {
    const colors = CELLS.map(() => 'red');
    expect(hasMatchingSwap(colors, 5, 'neumann')).toBe(true);
  });

  it('the swap mode decides whether a board is stuck', () => {
    const rules = rulesOf(8, 5, 'neumann');
    const snap = stuckSnapshot(rules);
    expect(hasMatchingSwap(snap, 5, 'neumann')).toBe(false);
    expect(hasMatchingSwap(snap, 5, 'free')).toBe(true);
    const board = new Board(rules);
    board.restoreSnapshot(snap);
    expect(board.isStuck()).toBe(true);
    board.rules.swapMode = 'free';
    expect(board.isStuck()).toBe(false);
  });
});

describe('reshuffle', () => {
  afterEach(() => vi.restoreAllMocks());

  for (const mode of MODES) {
    it(`moves every cube to another cell, keeping its color, leaving no match and a move (${mode})`, () => {
      for (const [colorCount, minMatchSize] of [[5, 5], [6, 4], [6, 5], [8, 4], [8, 5]]) {
        const rules = rulesOf(colorCount, minMatchSize, mode);
        const board = new Board(rules);
        board.restoreSnapshot(stuckSnapshot({ ...rules, swapMode: 'neumann' }));
        const before = new Map(board.cubes.map((c) => [c, c.colorKey]));
        const colorsBefore = board.snapshot();
        board.reshuffle();
        expect(board.cubes).toHaveLength(75);
        expect(new Map(board.cubes.map((c) => [c, c.colorKey]))).toEqual(before); // same cubes, same colors
        expect(sorted(board.snapshot())).toEqual(sorted(colorsBefore));
        expect(new Set(board.cubes.map((c) => `${c.plane}${c.gridX},${c.gridY},${c.gridZ}`)).size).toBe(75);
        expect(findMatches(board.cubes, minMatchSize)).toEqual([]);
        expect(board.isStuck()).toBe(false);
        expect(board.leftWallRows.flat().length + board.rightWallRows.flat().length + board.floorStrips.flat().length).toBe(75);
      }
    });
  }

  it('sends each cube toward its new cell, where it slides from its old position', () => {
    const board = new Board(rulesOf(8, 5, 'neumann'));
    board.restoreSnapshot(stuckSnapshot(board.rules));
    const from = new Map(board.cubes.map((c) => [c, { ...c.position }]));
    board.reshuffle();
    const w = (g) => (g === -1 ? WALL_POS : g * SPACING + OFFSET);
    for (const c of board.cubes) {
      expect([c.targetPos.x, c.targetPos.y, c.targetPos.z]).toEqual([w(c.gridX), w(c.gridY), w(c.gridZ)]);
      expect({ ...c.position }).toEqual(from.get(c));
    }
    expect(board.cubes.some((c) => c.position.distanceTo(c.targetPos) > 0)).toBe(true);
  });

  it('draws only from the board RNG, and the same RNG state gives the same board whatever the cube order', () => {
    const random = vi.spyOn(Math, 'random');
    const rules = rulesOf(8, 5, 'neumann');
    const snap = stuckSnapshot(rules);
    const play = (reverse) => {
      const board = new Board(rules);
      board.restoreSnapshot(snap);
      if (reverse) board.cubes.reverse(); // live play and a replay keep cubes in different orders
      board.rng.setState(12345);
      board.reshuffle();
      return [board.snapshot(), board.rng.getState()];
    };
    const [a, stateA] = play(false);
    expect(play(true)).toEqual([a, stateA]);
    expect(stateA).not.toBe(12345);
    expect(a).not.toEqual(snap);
    expect(random).not.toHaveBeenCalled();
  });

  it('tries at most RESHUFFLE_TRIES deals, one Fisher-Yates shuffle each, when no deal can work', () => {
    let calls = 0;
    const random = () => { calls++; return 0.5; };
    const colors = CELLS.map((_, i) => COLOR_KEYS[i % 8]);
    const from = reshuffle(colors, 76, 'free', random); // no group of 76 can ever form
    expect(calls).toBe(RESHUFFLE_TRIES * 74);
    expect(sorted(from)).toEqual(CELLS.map((_, i) => i).sort());
  });

  it('leaves empty cells empty', () => {
    const colors = CELLS.map((_, i) => COLOR_KEYS[i % 8]);
    colors[3] = null; colors[40] = null;
    const from = reshuffle(colors, 4, 'neumann', mulberry32(5));
    expect(from[3]).toBe(-1);
    expect(from[40]).toBe(-1);
    expect(sorted(from.filter((i) => i !== -1))).toEqual(sorted(colors.flatMap((c, i) => (c ? [i] : []))));
  });
});

describe('a new game never starts stuck', () => {
  it('reshuffles a stuck deal at once, with the cubes already in place', () => {
    const rules = rulesOf(8, 5, 'neumann');
    let reshuffled = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const board = new Board(rules);
      board.reset(seed);
      expect(board.isStuck(), `seed ${seed}`).toBe(false);
      expect(findMatches(board.cubes, 5)).toEqual([]);
      for (const c of board.cubes) expect(c.position.distanceTo(c.targetPos)).toBe(0);
      const plain = new Board({ ...rules, swapMode: 'free' });
      plain.reset(seed);
      if (!hasMatchingSwap(plain.snapshot(), 5, 'neumann')) {
        reshuffled++;
        expect(board.snapshot()).not.toEqual(plain.snapshot());
      } else {
        expect(board.snapshot()).toEqual(plain.snapshot()); // a deal that is not stuck is left alone
      }
    }
    expect(reshuffled).toBeGreaterThan(5);
  });
});

describe('the turn flow reshuffles a stuck board', () => {
  function game(rules, snap, { gameSpeed = 1 } = {}) {
    const board = new Board(rules);
    board.reset(1);
    board.restoreSnapshot(snap);
    const events = new Emitter();
    const state = new GameState(events);
    state.hasUserInteracted = true;
    state.gameSpeed = gameSpeed;
    const clock = manualClock();
    const turn = new Turn({ board, state, events, rules, schedule: clock.schedule });
    const log = [];
    for (const name of [EVENTS.SWAP, EVENTS.ROUND, EVENTS.SHUFFLE, EVENTS.CHAIN_END, EVENTS.CHAIN_CANCEL]) {
      events.on(name, (p) => log.push([name, clock.now, state.isProcessing, board.snapshot().join()]));
    }
    return { board, state, events, clock, turn, log };
  }
  /** A legal swap, of two colors, that leaves the board stuck if it was (a swap can also unstick it). */
  const legalSwap = (board) => {
    let any = null;
    for (const a of board.cubes) {
      for (const b of board.cubes) {
        if (a.colorKey === b.colorKey || !canSwap('neumann', a, b)) continue;
        any ??= [a, b];
        board.swap(a, b);
        const stuck = board.isStuck();
        board.swap(a, b);
        if (stuck) return [a, b];
      }
    }
    return any;
  };

  it('says so, waits, reshuffles, lets the cubes slide, then ends the turn, in progress all along', () => {
    const rules = rulesOf(8, 5, 'neumann');
    const { board, state, clock, turn, log } = game(rules, stuckSnapshot(rules), { gameSpeed: 1.6 });
    const [a, b] = legalSwap(board);
    turn.trySwap(a, b);
    const swapped = board.snapshot().join();
    clock.runAll();
    const [swap, shuffle, end, ...rest] = log;
    expect(rest).toEqual([]);
    expect([swap[0], shuffle[0], end[0]]).toEqual([EVENTS.SWAP, EVENTS.SHUFFLE, EVENTS.CHAIN_END]);
    expect(shuffle[1]).toBe(TIMING.swapToMatch * 1.6);
    expect(shuffle[2]).toBe(true);
    expect(shuffle[3]).toBe(swapped); // the stuck board, before it moves
    expect(end[1]).toBe(shuffle[1] + (TIMING.shuffle + TIMING.shuffleSettle) * 1.6);
    expect(end[3]).not.toBe(swapped);
    expect(end[3]).toBe(board.snapshot().join()); // CHAIN_END (and the replay log) sees the reshuffled board
    expect(state.isProcessing).toBe(false);
    expect(board.isStuck()).toBe(false);
  });

  it('reshuffles once a turn at most, even if the reshuffle leaves the board stuck', () => {
    const rules = rulesOf(8, 76, 'neumann'); // nothing can ever match
    const { board, turn, clock, log } = game(rules, stuckSnapshot(rulesOf(8, 5, 'neumann')));
    const [a, b] = legalSwap(board);
    turn.trySwap(a, b);
    clock.runAll();
    expect(log.map((e) => e[0])).toEqual([EVENTS.SWAP, EVENTS.SHUFFLE, EVENTS.CHAIN_END]);
    turn.trySwap(...legalSwap(board));
    clock.runAll();
    expect(log.map((e) => e[0]).slice(3)).toEqual([EVENTS.SWAP, EVENTS.SHUFFLE, EVENTS.CHAIN_END]); // and again next turn
  });

  it('a turn cancelled before the reshuffle leaves the board as it was', () => {
    const rules = rulesOf(8, 5, 'neumann');
    const { board, turn, clock, log, state } = game(rules, stuckSnapshot(rules));
    turn.trySwap(...legalSwap(board));
    while (!log.some((e) => e[0] === EVENTS.SHUFFLE)) expect(clock.step()).toBe(true);
    const stuck = board.snapshot();
    turn.cancel();
    clock.runAll();
    expect(board.snapshot()).toEqual(stuck);
    expect(log.map((e) => e[0])).toEqual([EVENTS.SWAP, EVENTS.SHUFFLE, EVENTS.CHAIN_CANCEL]);
    expect(state.isProcessing).toBe(false);
  });

  it('a turn that leaves the board with a move does not reshuffle', () => {
    const rules = rulesOf(6, 4, 'moore');
    const dealt = new Board(rules);
    dealt.reset(1000);
    const { board, turn, clock, log } = game(rules, dealt.snapshot());
    turn.trySwap(...legalSwap(board));
    clock.runAll();
    expect(board.isStuck()).toBe(false);
    expect(log.map((e) => e[0])).not.toContain(EVENTS.SHUFFLE);
    expect(log.at(-1)[0]).toBe(EVENTS.CHAIN_END);
  });

  it('an animated replay of the move reshuffles into the board that was logged', () => {
    const rules = rulesOf(8, 5, 'neumann');
    const { board, state, events, clock, turn, log } = game(rules, stuckSnapshot(rules));
    const replay = new Replay({
      board, state, events, swap: (x, y) => turn.trySwap(x, y), cancelTurn: () => turn.cancel(), schedule: clock.schedule,
    });
    replay.connect();
    replay.startLog(1, {});
    board.cubes.reverse(); // live play keeps cubes in another order than a replay, which restores snapshots
    turn.trySwap(...legalSwap(board));
    clock.runAll();
    expect(log.some((e) => e[0] === EVENTS.SHUFFLE)).toBe(true);
    const logged = replay.log.snapshots[1];
    expect(logged).toEqual(board.snapshot());

    replay.enter();
    replay.jump(0);
    replay.animatedStep();
    clock.runAll();
    expect(replay.index).toBe(1);
    expect(board.snapshot()).toEqual(logged);
    expect(log.filter((e) => e[0] === EVENTS.SHUFFLE)).toHaveLength(2);
  });
});
