/**
 * Game sounds, driven by turn events (game/events.js). Each sound plays as the original
 * turn flow played it, including which ones wait for the player's first click.
 *
 * Subscribe this before progress tracking: discovering a shape plays its jingle from
 * the progress listener, and the original played the match sound first.
 */
import { EVENTS } from '../game/events.js';

/** Sound for each bonus type. Panel Clear reuses the Line Clear sound. */
const BONUS_SOUNDS = {
    boxedIn: (s) => s.boxedIn(),
    tripleThreat: (s) => s.combo(3),
    smartMove: (s) => s.smartMove(),
    lineClear: (s) => s.lineClear(),
    panelClear: (s) => s.lineClear(),
};

/** Gap in ms between the pops of consecutive cubes in a matched group. */
const POP_STAGGER = 30;

/**
 * @param {import('../game/events.js').Emitter} events
 * @param {import('./sound-manager.js').RetroSoundManager} sound
 */
export function connectSounds(events, sound) {
    events.on(EVENTS.SELECT, () => sound.click());
    events.on(EVENTS.SWAP_REJECTED, () => sound.invalidSwap());
    events.on(EVENTS.SWAP, () => sound.swap());
    events.on(EVENTS.ROUND, ({ comboLevel, interacted }) => {
        if (!interacted) return;
        if (comboLevel > 1) sound.combo(comboLevel);
        else sound.match();
    });
    events.on(EVENTS.CUBE_POP, ({ groupIndex, index, interacted }) => {
        if (interacted) sound.explode(index * POP_STAGGER, groupIndex);
    });
    events.on(EVENTS.BONUS, ({ type, interacted }) => {
        if (interacted) BONUS_SOUNDS[type](sound);
    });
}
