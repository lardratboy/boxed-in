import { describe, it, expect } from 'vitest';
import { COLOR_KEYS } from '../../src/config.js';
import { Board } from '../../src/core/board.js';
import { encodeBoard, loadFixtures } from '../fixtures/fixtures.js';

/**
 * Headless parity: replay every golden fixture against core/ alone, with no browser.
 * Each move is a swap followed by resolving matches until the board is stable; that is
 * what the game's turn flow does to the board (its timers only add animation), and
 * Board.settle() is the same remove-matches + gravity loop. Checks the board, the RNG
 * state and the combo level (rounds with matches) after every move.
 *
 * Score and Collection stats are not checked here yet: they live in the turn flow,
 * which moves to core/ in step 1.7. The browser parity test checks them meanwhile.
 */
const fixtures = loadFixtures();

describe.each(fixtures.map((f) => [f.seed, f]))('seed %s', (_, fixture) => {
  it.each(fixture.cases.map((c) => [c.id, c]))('%s', (_, c) => {
    const rules = {
      colorKeys: COLOR_KEYS.slice(0, c.settings.colorCount),
      minMatchSize: c.settings.minMatchSize,
    };
    const board = new Board(rules);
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
      const rounds = board.settle();
      expect(state(rounds), `after move ${i + 1}: ${JSON.stringify(step.move)}`)
        .toEqual({ board: step.board, rngState: step.rngState, comboLevel: step.comboLevel });
    }
  });
});
