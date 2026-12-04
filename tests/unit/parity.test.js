import { describe, it, expect } from 'vitest';
import { COLOR_KEYS } from '../../src/config.js';
import { Board } from '../../src/core/board.js';
import { Emitter } from '../../src/game/events.js';
import { GameState } from '../../src/game/game-state.js';
import { Turn } from '../../src/game/turn.js';
import { Progress } from '../../src/persistence/progress.js';
import { FamilyCollection } from '../../src/persistence/families.js';
import { trackProgress } from '../../src/persistence/track-progress.js';
import { encodeBoard, loadFixtures } from '../fixtures/fixtures.js';
import { manualClock } from './manual-clock.js';
import { memoryStorage } from './original-source.js';

/**
 * Headless parity: replay every golden fixture against core/ and game/ alone, with no
 * browser. Two checks per case:
 *
 * - board: each move is a swap followed by Board.settle(), the remove-matches + gravity
 *   loop the turn flow performs (its timers only add animation), then the reshuffle of a
 *   stuck board (2.15). Board, RNG state and combo level (rounds with matches) after every move.
 * - turn flow: the real Turn, with its timers on a manual clock and progress tracking on
 *   in-memory storage. Adds the score after every move and the final award counts, stats
 *   and shape families, so this covers scoring, bonuses and the Collection as well.
 */
const fixtures = loadFixtures();

const rulesFor = (c) => ({
  colorKeys: COLOR_KEYS.slice(0, c.settings.colorCount),
  minMatchSize: c.settings.minMatchSize,
  swapMode: c.settings.swapMode,
});

describe.each(fixtures.map((f) => [f.seed, f]))('seed %s', (_, fixture) => {
  it.each(fixture.cases.map((c) => [c.id, c]))('board: %s', (_, c) => {
    const board = new Board(rulesFor(c));
    board.reset(fixture.seed);
    const state = (comboLevel) => ({
      board: encodeBoard(board.snapshot()), rngState: board.rng.getState(), comboLevel,
    });
    const { score: _s, ...initial } = c.initial;
    expect(state(c.initial.comboLevel), 'initial board').toEqual(initial);

    for (const [i, step] of c.steps.entries()) {
      const a = board.find(step.move.c1), b = board.find(step.move.c2);
      expect(a && b, `move ${i + 1}: cubes exist`).toBeTruthy();
      board.swap(a, b);
      let rounds = board.settle();
      if (board.isStuck()) { board.reshuffle(); rounds += board.settle(); }
      expect(state(rounds), `after move ${i + 1}: ${JSON.stringify(step.move)}`)
        .toEqual({ board: step.board, rngState: step.rngState, comboLevel: step.comboLevel });
    }
  });

  it.each(fixture.cases.map((c) => [c.id, c]))('turn flow: %s', (_, c) => {
    const board = new Board(rulesFor(c));
    board.reset(fixture.seed);
    const events = new Emitter();
    const state = new GameState(events);
    const progress = new Progress(memoryStorage());
    const clock = manualClock();
    const families = new FamilyCollection({
      storage: memoryStorage(), colorsInPlay: () => rulesFor(c).colorKeys, schedule: clock.schedule, cancel: () => {},
    });
    trackProgress(events, progress, families);
    const turn = new Turn({ board, state, events, rules: { swapMode: c.settings.swapMode }, schedule: clock.schedule });
    const read = () => ({
      board: encodeBoard(board.snapshot()), score: state.score,
      rngState: board.rng.getState(), comboLevel: state.comboLevel,
    });

    // As the capture did: let the load-time check run before the first click.
    turn.resolveAtLoad();
    clock.runAll();
    expect(read(), 'initial board').toEqual(c.initial);
    state.hasUserInteracted = true;

    for (const [i, step] of c.steps.entries()) {
      const { move, ...expected } = step;
      turn.trySwap(board.find(move.c1), board.find(move.c2));
      clock.runAll();
      expect(state.isProcessing).toBe(false);
      expect(read(), `after move ${i + 1}: ${JSON.stringify(move)}`).toEqual(expected);
    }
    const shapes = Object.fromEntries(Object.entries(progress.data.shapes).map(([k, v]) => [k, v.count]));
    expect({ shapes, stats: progress.data.stats, families: families.families }, 'final awards, stats and families').toEqual(c.progress);
  });
});
