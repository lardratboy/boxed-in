/**
 * The turn flow: swap -> find matches -> highlight -> inflate -> pop -> clear -> gravity
 * -> repeat until no matches remain, then reshuffle the board if it is stuck (2.15). Owns the gameplay timers (each delay is scaled by
 * state.gameSpeed when it is scheduled) and emits events (game/events.js) instead of
 * touching the DOM or sound. The original trySwap and processMatches, moved.
 *
 * cancel() abandons the turn in progress: its pending timers do nothing when they fire. A new
 * game and replay (jumping or leaving during an animated move) cancel the turn before they
 * replace the board, so no timer of the old turn runs on the new board.
 *
 * @typedef {import('../core/cube.js').LogicalCube} LogicalCube
 * @typedef {(fn: () => void, ms: number) => unknown} Schedule
 */
import { TIMING } from '../config.js';
import { canSwap } from '../core/adjacency.js';
import { chainPoints, roundBonuses } from '../core/scoring.js';
import { EVENTS } from './events.js';

export class Turn {
    /**
     * @param {{ board: import('../core/board.js').Board,
     *           state: import('./game-state.js').GameState,
     *           events: import('./events.js').Emitter,
     *           rules: { swapMode: 'neumann'|'moore'|'free' },
     *           schedule?: Schedule }} deps
     *   rules is read on every swap, so the game can pass a getter.
     *   schedule defaults to setTimeout; tests pass a manual clock.
     */
    constructor({ board, state, events, rules, schedule = (fn, ms) => setTimeout(fn, ms) }) {
        this.board = board;
        this.state = state;
        this.events = events;
        this.rules = rules;
        this.schedule = schedule;
        /** Bumped by cancel(); a timer runs only if no cancel came since it was scheduled. */
        this.generation = 0;
        /** Points the current move has scored so far: its bonuses, then its chain score. */
        this.movePoints = 0;
        /** Whether the current turn has reshuffled the board: one reshuffle a turn at most. */
        this.shuffled = false;
    }

    /** Schedule `fn` for this turn: it does nothing if the turn is cancelled first. */
    later(fn, ms) {
        const generation = this.generation;
        this.schedule(() => { if (generation === this.generation) fn(); }, ms);
    }

    /**
     * Abandon the turn in progress, if any: its timers will do nothing, and a chain under way
     * ends without its chain score (bonuses already scored stay), emitting CHAIN_CANCEL.
     * @returns {boolean} whether a chain was under way
     */
    cancel() {
        const { state, events } = this;
        this.generation++;
        if (!state.isProcessing) return false;
        const { comboLevel, comboCubesTotal: cubesCleared } = state;
        events.emit(EVENTS.CHAIN_CANCEL, { comboLevel, cubesCleared, score: state.score, ...this.context() });
        state.isProcessing = false;
        state.comboLevel = 0;
        state.comboCubesTotal = 0;
        state.lastSwappedCubes = { cube1: null, cube2: null };
        return true;
    }

    /** Flags every event carries, read now. */
    context() {
        return { interacted: this.state.hasUserInteracted, replaying: this.state.replayAnimating };
    }

    /**
     * The one-shot match check after the page loads (not scaled by gameSpeed). The board
     * starts settled, so it normally finds nothing; before the first click nothing scores.
     */
    resolveAtLoad() {
        this.later(() => { if (!this.state.isProcessing) { this.shuffled = false; this.processMatches(); } }, TIMING.initialResolve);
    }

    /**
     * Swap two cubes and resolve the chain that follows. Replay skips the swap-mode check.
     * @param {LogicalCube} c1 @param {LogicalCube} c2
     */
    trySwap(c1, c2) {
        const { state, events } = this;
        if (!state.replayAnimating) {
            if (!canSwap(this.rules.swapMode, c1, c2)) {
                events.emit(EVENTS.SWAP_REJECTED, { c1, c2 });
                state.select(null);
                return;
            }
        }

        state.isProcessing = true;
        state.comboLevel = 0; state.comboCubesTotal = 0;
        this.movePoints = 0;
        this.shuffled = false;
        events.emit(EVENTS.SWAP, { c1, c2, ...this.context() });

        this.board.swap(c1, c2);
        state.lastSwappedCubes = { cube1: c1, cube2: c2 };
        state.select(null);
        this.later(() => this.processMatches(), TIMING.swapToMatch * state.gameSpeed);
    }

    /**
     * One round: clear the board's matches and schedule the next round, or end the turn (after
     * reshuffling the board, if it is stuck).
     */
    processMatches() {
        const { board, state, events } = this;
        const matches = board.findMatches();
        if (matches.length === 0) {
            if (!this.shuffled && board.isStuck()) this.shuffle();
            else this.endChain();
            return;
        }

        state.comboLevel++;
        let cubesCleared = 0;
        matches.forEach(group => cubesCleared += group.length);
        state.comboCubesTotal += cubesCleared;

        // Phase 1: Highlight all matched cubes
        const matchedCubes = [];
        matches.forEach(group => {
            group.forEach(c => {
                if (!c.isDying && c.matchPhase === 0) {
                    c.position.copy(c.targetPos); // Snap to final position before removal animation
                    c.matchPhase = 1;
                    matchedCubes.push(c);
                }
            });
        });
        events.emit(EVENTS.ROUND, {
            groups: matches, comboLevel: state.comboLevel, cubesCleared,
            comboCubesTotal: state.comboCubesTotal, ...this.context(),
        });

        // Phase 2: After highlight pause, inflate
        this.later(() => {
            matchedCubes.forEach(c => { c.matchPhase = 2; });
        }, TIMING.highlight * state.gameSpeed);

        // Phase 3: After inflate, pop — particles, sounds, mark dying
        this.later(() => {
            matches.forEach((group, gi) => {
                group.forEach((c, ci) => {
                    if (c.matchPhase > 0 && !c.isDying) {
                        c.isDying = true;
                        c.matchPhase = 0;
                        events.emit(EVENTS.CUBE_POP, { cube: c, groupIndex: gi, index: ci, interacted: state.hasUserInteracted });
                    }
                });
            });
        }, TIMING.pop * state.gameSpeed);

        const bonuses = roundBonuses({
            cubes: board.cubes, matched: matchedCubes, comboLevel: state.comboLevel,
            swapped: state.lastSwappedCubes, interacted: state.hasUserInteracted,
        });
        if (state.comboLevel === 1 && state.lastSwappedCubes.cube1 && state.lastSwappedCubes.cube2) {
            state.lastSwappedCubes = { cube1: null, cube2: null };
        }
        for (const bonus of bonuses) {
            state.addScore(bonus.points);
            this.movePoints += bonus.points;
            events.emit(EVENTS.BONUS, { ...bonus, ...this.context() });
        }

        // Wait for highlight + inflate + shrink before cleanup
        this.later(() => {
            // Remove dead cubes from array
            board.cubes = board.cubes.filter(c => !c.isDying);
            board.updateRowArrays();
            board.applyGravity();
            this.later(() => this.processMatches(), TIMING.nextRound * state.gameSpeed);
        }, TIMING.clear * state.gameSpeed);
    }

    /**
     * The board is stuck (core/moves.js): say so, reshuffle it, let the cubes slide, then look
     * again. The reshuffle leaves no match, so that ends the turn. The turn stays in progress
     * meanwhile, so no click lands on the board, and its chain score waits for the end.
     */
    shuffle() {
        const { board, state, events } = this;
        this.shuffled = true;
        state.isProcessing = true;
        events.emit(EVENTS.SHUFFLE, this.context());
        this.later(() => {
            board.reshuffle();
            this.later(() => this.processMatches(), TIMING.shuffleSettle * state.gameSpeed);
        }, TIMING.shuffle * state.gameSpeed);
    }

    /** No matches remain: score the chain (not before the first click) and end the turn. */
    endChain() {
        const { state, events } = this;
        state.isProcessing = false;
        const cubesCleared = state.comboCubesTotal;
        let points = 0;
        if (cubesCleared > 0) {
            if (state.hasUserInteracted) {
                points = chainPoints(cubesCleared, state.comboLevel);
                state.addScore(points);
                this.movePoints += points;
            }
            state.comboCubesTotal = 0;
        }
        events.emit(EVENTS.CHAIN_END, {
            comboLevel: state.comboLevel, cubesCleared, points, movePoints: this.movePoints, score: state.score,
            ...this.context(),
        });
    }
}
