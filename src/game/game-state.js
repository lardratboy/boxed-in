/**
 * Mutable state of a game in progress: score, combo, selection and turn flags. The turn
 * flow (game/turn.js) changes it; the UI and replay read it. No DOM.
 *
 * @typedef {import('../core/cube.js').LogicalCube} LogicalCube
 */
import { SELECTED_SCALE } from '../config.js';
import { EVENTS } from './events.js';

export class GameState {
    /**
     * @param {import('./events.js').Emitter} events
     * @param {{ score?: number }} [init]
     */
    constructor(events, { score = 0 } = {}) {
        this.events = events;
        /** Lifetime score (it is saved in the progress stats, not reset per game). */
        this.score = score;
        /** Rounds with matches in the current turn; kept after the turn ends until the next swap. */
        this.comboLevel = 0;
        /** Cubes cleared so far in the current turn. */
        this.comboCubesTotal = 0;
        /** True from a swap until its chain resolves; input is ignored meanwhile. */
        this.isProcessing = false;
        /** False until the first click: until then nothing is recorded and no sound plays. */
        this.hasUserInteracted = false;
        /** True while replay is animating a recorded move. */
        this.replayAnimating = false;
        /** Multiplier for every gameplay timer (SPEED_MAP); replay changes it temporarily. */
        this.gameSpeed = 1.0;
        /** @type {LogicalCube|null} */
        this.selectedCube = null;
        /** The last swap's cubes, until the first round of its chain checks Smart Move. */
        this.lastSwappedCubes = { cube1: null, cube2: null };
    }

    /**
     * Select a cube (or deselect with null). The previous selection, if any, is released.
     * @param {LogicalCube|null} cube
     */
    select(cube) {
        if (this.selectedCube) {
            this.selectedCube.isSelected = false;
            this.selectedCube.scale = 1.0;
        }
        this.selectedCube = cube;
        if (cube) {
            cube.isSelected = true;
            cube.scale = SELECTED_SCALE; // Animation handled by renderer reading this value
            this.events.emit(EVENTS.SELECT, { cube });
        }
    }

    /** Add points and announce the new score. @param {number} points */
    addScore(points) {
        this.score += points;
        this.events.emit(EVENTS.SCORE, { score: this.score });
    }
}
