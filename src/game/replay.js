/**
 * The replay system: the move log of live play, and replay mode, which steps back and forth
 * through the logged board states, animates logged moves, and can fork a new game from any of
 * them ("Play from here"). Moved from the original; it owns its timers and emits REPLAY_*
 * events (game/events.js) where the original wrote to the DOM.
 *
 * Unlike the original (fixed in 2.3), jumping, leaving or forking during an animated move first
 * stops that move (stopAnimation): its pending swap never runs and its chain is cancelled, so it
 * can no longer finish on another board or step the index past the last board state. Leaving
 * replay also resets the auto-play button. A replay imported while a live chain is resolving
 * opens when that chain ends (the original opened it at once, and the live chain ran on).
 *
 * The move log is part of players' saved data and of exported replay files: its shape and key
 * order ({ seed, settings, moves, snapshots, scores, rngStates, maxWindow, version }) must not
 * change. moves[i] leads from snapshots[i] to snapshots[i + 1]; scores and rngStates match
 * snapshots. `version` (REPLAY_FORMAT_VERSION, new in 2.5) names the gameplay rules the moves
 * were played under; a file with another version (or none, as 0.9 exported) is not imported,
 * because its moves would replay into different boards.
 *
 * @typedef {import('./turn.js').Turn} Turn
 * @typedef {{ plane: string, gx: number, gy: number, gz: number }} CubeRef
 * @typedef {{ c1: CubeRef, c2: CubeRef }} Move
 * @typedef {{ seed: number, settings: object, moves: Move[], snapshots: (string|null)[][],
 *             scores: number[], rngStates: number[], maxWindow: number, version: number }} MoveLog
 */
import { EVENTS } from './events.js';

/**
 * The replay format version. Bump it whenever a change makes the same moves play out differently
 * (the RNG calls, refill or matching rules, scoring). 0.9's files had no version; 2 is 2.5's
 * smart-refill fix and scoring before the first click; 3 is 2.15's reshuffle of a stuck board.
 */
export const REPLAY_FORMAT_VERSION = 3;

/** Playback speeds the speed button cycles through (1× is the default). */
export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
const DEFAULT_SPEED_INDEX = 2;
const MAX_WINDOW = 25;
/** Replay timings in ms at 1× playback (they divide by the playback speed). */
const SELECT_PAUSE_MS = 300, NEXT_MOVE_MS = 500, MIN_NEXT_MOVE_MS = 100, PULSE_MS = 600;

const sameCell = (c, r) => c.plane === r.plane && c.gridX === r.gx && c.gridY === r.gy && c.gridZ === r.gz;

export class Replay {
    /**
     * @param {{ board: import('../core/board.js').Board, state: import('./game-state.js').GameState,
     *           events: import('./events.js').Emitter, swap: (a: any, b: any) => void,
     *           cancelTurn?: () => void, save?: (log: MoveLog) => void,
     *           schedule?: (fn: () => void, ms: number) => void }} deps
     *   swap runs a move through the turn flow and cancelTurn abandons it (Turn.cancel); save stores
     *   the move log after each live turn; schedule defaults to setTimeout (tests pass a manual clock).
     */
    constructor({ board, state, events, swap, cancelTurn = () => {}, save = () => {}, schedule = (fn, ms) => setTimeout(fn, ms) }) {
        Object.assign(this, { board, state, events, swap, cancelTurn, save, schedule });
        /** @type {MoveLog} the live game's log (key order is part of the saved format) */
        this.log = {
            seed: null, settings: {}, moves: [], snapshots: [], scores: [], rngStates: [],
            maxWindow: MAX_WINDOW, version: REPLAY_FORMAT_VERSION,
        };
        this.active = false;       // replay mode
        this.index = 0;            // snapshot shown
        /** @type {MoveLog|null} the log being replayed: the live one, or an imported file */
        this.data = null;
        this.liveSnapshot = null;  // live board and score, restored on exit
        this.liveScore = 0;
        this.autoPlaying = false;
        this.coefficient = 1;      // playback speed
        this.savedGameSpeed = null;
        this.speedIndex = DEFAULT_SPEED_INDEX;
        /** @type {{ cubes: object[] }|null} the animated move under way (its swap may be pending) */
        this.animation = null;
        /** @type {MoveLog|null} a replay imported during a live chain, opened when it ends */
        this.pendingLoad = null;
    }

    /** Record live play: moves on SWAP, board states on CHAIN_END; drive animated replay. */
    connect() {
        this.events.on(EVENTS.SWAP, ({ c1, c2, interacted, replaying }) => {
            // Record move for replay (before positions swap)
            if (interacted && !replaying) this.recordMove(c1, c2);
        });
        this.events.on(EVENTS.CHAIN_END, ({ interacted, replaying }) => {
            // Record board state for replay
            if (interacted && !replaying) { this.recordSnapshot(); this.save(this.log); }
            // Notify animated replay that chain is done
            if (replaying) this.onChainComplete();
            else if (this.pendingLoad) { const data = this.pendingLoad; this.pendingLoad = null; this.load(data); }
        });
        // A new game cancelled the live chain: drop an import waiting for it.
        this.events.on(EVENTS.CHAIN_CANCEL, ({ replaying }) => { if (!replaying) this.pendingLoad = null; });
    }

    // ---- Move log ----

    /** Start a new log for a freshly reset board. @param {number} seed @param {object} settings */
    startLog(seed, settings) {
        const log = this.log;
        log.seed = seed;
        log.settings = settings;
        log.moves = [];
        log.snapshots = [this.board.snapshot()];
        log.scores = [this.state.score];
        log.rngStates = [this.board.rng.getState()];
    }

    recordMove(c1, c2) {
        this.log.moves.push({
            c1: { plane: c1.plane, gx: c1.gridX, gy: c1.gridY, gz: c1.gridZ },
            c2: { plane: c2.plane, gx: c2.gridX, gy: c2.gridY, gz: c2.gridZ }
        });
    }

    recordSnapshot() {
        const log = this.log;
        log.snapshots.push(this.board.snapshot());
        log.scores.push(this.state.score);
        log.rngStates.push(this.board.rng.getState());
        // Trim to sliding window
        while (log.moves.length > log.maxWindow) {
            log.moves.shift();
            log.snapshots.shift();
            log.scores.shift();
            log.rngStates.shift();
        }
    }

    // ---- Entering and leaving replay ----

    enter() {
        if (this.active || this.state.isProcessing) return;
        if (this.log.snapshots.length < 2) {
            console.log('Not enough moves to replay');
            return;
        }
        // Save live state so we can restore on exit
        this.open(this.log, this.log.snapshots.length - 1); // start at latest
    }

    /**
     * Replay an imported file, from its first move (once a live chain under way has ended).
     * Returns false if the file is not a replay of this format version.
     * @param {MoveLog} data
     */
    load(data) {
        if (!data.snapshots || !data.moves || data.snapshots.length < 2) {
            console.warn('Invalid replay file');
            return false;
        }
        if (data.version !== REPLAY_FORMAT_VERSION) {
            console.warn(`Replay file is format ${data.version ?? 1}; this game plays format ${REPLAY_FORMAT_VERSION}`);
            return false;
        }
        if (!this.active && this.state.isProcessing) { this.pendingLoad = data; return true; }
        // Exit current replay if active
        if (this.active) this.exit();
        // Save live state and enter replay with imported data
        this.open(data, 0);
        return true;
    }

    /** @param {MoveLog} data @param {number} index */
    open(data, index) {
        this.liveSnapshot = this.board.snapshot();
        this.liveScore = this.state.score;
        this.active = true;
        this.data = data;
        this.index = index;
        this.board.restoreSnapshot(data.snapshots[index]);
        this.events.emit(EVENTS.REPLAY_OPEN, { index, last: data.snapshots.length - 1 });
        this.emitPosition();
    }

    exit() {
        if (!this.active) return;
        this.active = false;
        this.endPlayback();
        // Restore live game state
        if (this.liveSnapshot) {
            this.board.restoreSnapshot(this.liveSnapshot);
            this.liveSnapshot = null;
        }
        this.state.score = this.liveScore;
        this.events.emit(EVENTS.REPLAY_SCORE, { score: this.state.score, live: true });
        this.events.emit(EVENTS.REPLAY_CLOSE);
    }

    /** Leave replay and play on from the board shown, forking the log there. */
    playFromHere() {
        if (!this.active || !this.data) return;
        this.stopAnimation(); // fork at the board shown, before any move under way
        const data = this.data, i = this.index, log = this.log;
        // Restore board at this point
        this.board.restoreSnapshot(data.snapshots[i]);
        // Restore PRNG so new cube spawns are deterministic from this fork
        if (data.rngStates && data.rngStates[i] !== undefined) this.board.rng.setState(data.rngStates[i]);
        // Set score to historical value at this point
        this.state.score = data.scores[i] || 0;
        this.events.emit(EVENTS.REPLAY_SCORE, { score: this.state.score, live: true });
        // Truncate moveLog to this fork point — new moves append from here
        log.seed = data.seed;
        log.settings = data.settings;
        log.moves = data.moves.slice(0, i);
        log.snapshots = data.snapshots.slice(0, i + 1);
        log.scores = data.scores.slice(0, i + 1);
        log.rngStates = data.rngStates ? data.rngStates.slice(0, i + 1) : [];
        // Exit replay without restoring live state
        this.active = false;
        this.endPlayback();
        this.liveSnapshot = null;
        this.events.emit(EVENTS.REPLAY_CLOSE);
        this.state.isProcessing = false;
        this.state.hasUserInteracted = true;
    }

    /** Stop auto-play (resetting its button) and any animated move. */
    endPlayback() {
        this.stopAnimation();
        this.autoPlaying = false;
        this.emitAutoPlay();
        this.data = null;
    }

    /**
     * Stop the animated move under way, if any: its pending swap won't run, its chain is cancelled
     * (no CHAIN_END, so the index stays on the board before the move), and the game speed is restored.
     */
    stopAnimation() {
        const animation = this.animation;
        this.animation = null;
        if (!this.state.replayAnimating) return;
        animation?.cubes.forEach(c => { c.isSelected = false; });
        this.cancelTurn();
        if (this.savedGameSpeed !== null) { this.state.gameSpeed = this.savedGameSpeed; this.savedGameSpeed = null; }
        this.state.replayAnimating = false;
    }

    // ---- Stepping through board states ----

    jump(index) {
        if (!this.data) return;
        this.stopAnimation();
        this.index = Math.max(0, Math.min(this.data.snapshots.length - 1, index));
        this.board.restoreSnapshot(this.data.snapshots[this.index]);
        this.emitPosition();
        // Show historical score
        if (this.data.scores[this.index] !== undefined) {
            this.events.emit(EVENTS.REPLAY_SCORE, { score: this.data.scores[this.index], live: false });
        }
    }

    step(delta) {
        const newIndex = this.index + delta;
        if (newIndex < 0 || newIndex >= this.data.snapshots.length) {
            if (this.state.replayAnimating) this.jump(this.index); // stop the move, stay on this board
            return;
        }
        this.jump(newIndex);
        // Highlight the move that led to this state
        if (delta > 0 && this.index > 0) this.highlightMove(this.index);
        if (delta < 0) this.highlightMove(this.index + 1);
    }

    /** Pulse the two cubes of move `moveIndex` (1-based) and name the move. */
    highlightMove(moveIndex) {
        if (!this.data || moveIndex < 1 || moveIndex > this.data.moves.length) {
            this.events.emit(EVENTS.REPLAY_HIGHLIGHT, { move: null });
            return;
        }
        const move = this.data.moves[moveIndex - 1];
        // Find and pulse the two swapped cubes
        const cube1 = this.board.cubes.find(c => sameCell(c, move.c1));
        const cube2 = this.board.cubes.find(c => sameCell(c, move.c2));
        [cube1, cube2].forEach(c => {
            if (!c) return;
            c.isSelected = true;
            this.schedule(() => { c.isSelected = false; }, PULSE_MS);
        });
        this.events.emit(EVENTS.REPLAY_HIGHLIGHT, { move });
    }

    emitPosition() {
        this.events.emit(EVENTS.REPLAY_POSITION, { index: this.index, last: this.data.snapshots.length - 1 });
    }

    // ---- Animated replay and auto-play ----

    /** Play the next logged move through the real turn flow, at the playback speed. */
    animatedStep() {
        if (!this.active || !this.data) return;
        if (this.state.replayAnimating) return;
        const data = this.data;
        if (this.index >= data.snapshots.length - 1) { this.stopAutoPlay(); return; }
        // Load board state at current index (before the move)
        this.board.restoreSnapshot(data.snapshots[this.index]);
        // Find the cubes to swap
        const move = data.moves[this.index];
        if (!move) { this.stopAutoPlay(); return; }
        const cube1 = this.board.cubes.find(c => sameCell(c, move.c1));
        const cube2 = this.board.cubes.find(c => sameCell(c, move.c2));
        if (!cube1 || !cube2) {
            console.warn('Replay: could not find cubes for move', this.index, move);
            this.stopAutoPlay();
            return;
        }
        this.state.replayAnimating = true;
        this.savedGameSpeed = this.state.gameSpeed;
        this.state.gameSpeed = this.savedGameSpeed / this.coefficient;
        // Restore PRNG state to match original game at this point
        if (data.rngStates && data.rngStates[this.index] !== undefined) this.board.rng.setState(data.rngStates[this.index]);
        // Highlight the cubes about to swap
        cube1.isSelected = true;
        cube2.isSelected = true;
        const animation = { cubes: [cube1, cube2] };
        this.animation = animation;
        // Brief pause to show selection, then execute swap (unless the move was stopped)
        this.schedule(() => {
            if (this.animation !== animation) return;
            cube1.isSelected = false;
            cube2.isSelected = false;
            this.swap(cube1, cube2);
        }, SELECT_PAUSE_MS / this.coefficient);
    }

    onChainComplete() {
        if (!this.animation) return; // not our move (stopped moves are cancelled, so never get here)
        this.animation = null;
        this.state.replayAnimating = false;
        if (this.savedGameSpeed !== null) { this.state.gameSpeed = this.savedGameSpeed; this.savedGameSpeed = null; }
        this.index++;
        // Snap score to historical value
        if (this.data && this.data.scores[this.index] !== undefined) {
            this.state.score = this.data.scores[this.index];
            this.events.emit(EVENTS.REPLAY_SCORE, { score: this.state.score, live: true });
        }
        this.emitPosition();
        // Continue auto-play if active
        if (this.autoPlaying && this.index < this.data.snapshots.length - 1) {
            this.schedule(() => this.animatedStep(), Math.max(MIN_NEXT_MOVE_MS, NEXT_MOVE_MS / this.coefficient));
        } else if (this.autoPlaying) {
            this.stopAutoPlay();
        }
    }

    toggleAutoPlay() {
        if (!this.active) return;
        this.autoPlaying = !this.autoPlaying;
        this.emitAutoPlay();
        if (this.autoPlaying) this.animatedStep();
    }

    stopAutoPlay() {
        this.autoPlaying = false;
        this.emitAutoPlay();
    }

    emitAutoPlay() {
        this.events.emit(EVENTS.REPLAY_AUTOPLAY, { playing: this.autoPlaying });
    }

    cycleSpeed() {
        this.speedIndex = (this.speedIndex + 1) % PLAYBACK_SPEEDS.length;
        this.coefficient = PLAYBACK_SPEEDS[this.speedIndex];
        this.events.emit(EVENTS.REPLAY_SPEED, { coefficient: this.coefficient });
    }

    // ---- Controls (replay bar buttons, slider and keys) ----

    toggle() { if (this.active) this.exit(); else this.enter(); }
    toStart() { if (this.active) { this.stopAutoPlay(); this.jump(0); } }
    stepBack() { if (this.active) { this.stopAutoPlay(); this.step(-1); } }
    stepForward() { if (this.active && !this.state.replayAnimating) this.animatedStep(); }
    toEnd() { if (this.active) { this.stopAutoPlay(); this.jump(this.data.snapshots.length - 1); } }
    /** @param {number} index */
    seek(index) { if (this.active) { this.stopAutoPlay(); this.jump(index); } }
    playFromHereButton() { if (this.active) this.playFromHere(); }
    close() { this.autoPlaying = false; this.exit(); }

    /** Whether there is a log with at least one move to export. */
    canExport() {
        const data = this.active ? this.data : this.log;
        return !!data && data.snapshots.length >= 2;
    }

    /** The log to export: the one being replayed, or the live one. Null if it has no moves. */
    exportData() {
        if (!this.canExport()) {
            console.log('No replay data to export');
            return null;
        }
        return this.active ? this.data : this.log;
    }
}
