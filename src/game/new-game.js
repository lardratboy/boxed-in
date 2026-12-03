/**
 * Start a new game: seed the board from the clock, deal it, and start a new replay log.
 * The original initBoard (on load, and when the color count changes).
 */

/**
 * @param {{ board: import('../core/board.js').Board, replay: import('./replay.js').Replay,
 *           rules: { colorCount: number, minMatchSize: number, swapMode: string },
 *           now?: () => number }} deps
 *   now defaults to Date.now; the seed it returns is saved with the replay log
 */
export function startNewGame({ board, replay, rules, now = Date.now }) {
    // Re-seed PRNG for deterministic replay
    const seed = now();
    board.reset(seed);
    // Record initial board state for replay
    replay.startLog(seed, { colorCount: rules.colorCount, minMatchSize: rules.minMatchSize, swapMode: rules.swapMode });
}
