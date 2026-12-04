/**
 * Turn-flow events and a tiny emitter. game/ emits them; audio, render, UI and progress
 * tracking subscribe. Listeners run synchronously, in the order they subscribed.
 *
 * Order matters for one pair: the combo HUD reads the best combo on CHAIN_END before
 * progress tracking updates it, so the HUD must subscribe first (see main wiring).
 *
 * Payloads. `interacted` is hasUserInteracted and `replaying` is replayAnimating, both
 * read when the event fires; "live" play (interacted && !replaying) is what gets recorded.
 *
 * - SELECT        { cube }  a cube was selected (deselecting emits nothing)
 * - SWAP_REJECTED { c1, c2 }  the swap mode forbids this swap
 * - SWAP          { c1, c2, interacted, replaying }  a swap starts; c1 and c2 still hold
 *                 their old cells (the replay log records them now)
 * - ROUND         { groups, comboLevel, cubesCleared, comboCubesTotal, interacted, replaying }
 *                 a round of matches was found; its cubes are now highlighted (matchPhase 1)
 * - CUBE_POP      { cube, groupIndex, index, interacted }  a matched cube pops (starts dying)
 * - BONUS         { type, points, count?, face?, interacted, replaying }  a bonus scored;
 *                 type is one of BONUS_TYPES in core/scoring.js
 * - SCORE         { score }  the score changed
 * - CHAIN_END     { comboLevel, cubesCleared, points, movePoints, score, interacted, replaying }
 *                 no matches remain; the turn is over. points = chain score (0 if none, or
 *                 before the first click); movePoints = everything the move scored, its
 *                 bonuses and chain score (2.7, for the personal records)
 * - CHAIN_CANCEL  { comboLevel, cubesCleared, score, interacted, replaying }  the turn was
 *                 abandoned mid-chain (Turn.cancel): no CHAIN_END and no chain score follow
 * - SHUFFLE       { interacted, replaying }  the turn left the board stuck (no legal swap makes
 *                 a match, 2.15): the board reshuffles after TIMING.shuffle, then CHAIN_END follows
 *
 * Replay events (game/replay.js); `last` is the index of the last board state:
 * - REPLAY_OPEN      { index, last }  replay mode started, showing board state `index`
 * - REPLAY_POSITION  { index, last }  the board state shown changed
 * - REPLAY_SCORE     { score, live }  show this score; live = it is now state.score (else
 *                    it is only the historical score of the board shown)
 * - REPLAY_HIGHLIGHT { move }  name the move that led here (null: hide the name)
 * - REPLAY_AUTOPLAY  { playing }  auto-play's on/off state, at the points the button updates
 * - REPLAY_SPEED     { coefficient }  the playback speed changed
 * - REPLAY_CLOSE     replay mode ended (exit or Play from here)
 *
 * @typedef {(payload: any) => void} Listener
 */

export const EVENTS = Object.freeze({
    SELECT: 'select',
    SWAP_REJECTED: 'swapRejected',
    SWAP: 'swap',
    ROUND: 'round',
    CUBE_POP: 'cubePop',
    BONUS: 'bonus',
    SCORE: 'score',
    CHAIN_END: 'chainEnd',
    CHAIN_CANCEL: 'chainCancel',
    SHUFFLE: 'shuffle',
    REPLAY_OPEN: 'replayOpen',
    REPLAY_POSITION: 'replayPosition',
    REPLAY_SCORE: 'replayScore',
    REPLAY_HIGHLIGHT: 'replayHighlight',
    REPLAY_AUTOPLAY: 'replayAutoPlay',
    REPLAY_SPEED: 'replaySpeed',
    REPLAY_CLOSE: 'replayClose',
});

export class Emitter {
    constructor() {
        /** @type {Map<string, Listener[]>} */
        this.listeners = new Map();
    }

    /**
     * @param {string} name @param {Listener} fn
     * @returns {() => void} unsubscribe
     */
    on(name, fn) {
        if (!this.listeners.has(name)) this.listeners.set(name, []);
        this.listeners.get(name).push(fn);
        return () => this.off(name, fn);
    }

    /** @param {string} name @param {Listener} fn */
    off(name, fn) {
        const list = this.listeners.get(name);
        if (!list) return;
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
    }

    /** Call every listener of `name`, in subscription order. @param {string} name @param {any} [payload] */
    emit(name, payload) {
        const list = this.listeners.get(name);
        if (!list) return;
        for (const fn of [...list]) fn(payload);
    }
}
