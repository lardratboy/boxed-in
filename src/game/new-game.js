/**
 * Start a new game: seed the board from the clock, deal it, and start a new replay log.
 * The original initBoard (on load, and when the color count changes). Unlike the original
 * (fixed in 2.3), it first leaves replay mode and cancels the turn in progress, so neither a
 * replay nor a chain still resolving when the color count changes runs on the new board.
 */

/**
 * @param {{ board: import('../core/board.js').Board, replay: import('./replay.js').Replay,
 *           rules: { colorCount: number, minMatchSize: number, swapMode: string },
 *           turn?: { cancel: () => unknown }, now?: () => number }} deps
 *   turn: the turn flow to cancel; now defaults to Date.now (the seed is saved with the replay log)
 */
export function startNewGame({ board, replay, rules, turn, now = Date.now }) {
    replay.exit();
    turn?.cancel();
    // Re-seed PRNG for deterministic replay
    const seed = now();
    board.reset(seed);
    // Record initial board state for replay
    replay.startLog(seed, { colorCount: rules.colorCount, minMatchSize: rules.minMatchSize, swapMode: rules.swapMode });
}
