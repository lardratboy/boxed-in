/**
 * The live game's move log, saved under localStorage 'boxedin-replay' after every live turn
 * (the original saves it but never reads it back). The original saveMoveLog.
 */
import { STORAGE_KEYS } from './storage.js';

/**
 * @param {import('../game/replay.js').MoveLog} log
 * @param {Storage} [storage]  defaults to localStorage, looked up inside the try as the
 *   original did, so a blocked storage only warns
 */
export function saveReplayLog(log, storage) {
    try {
        (storage ?? localStorage).setItem(STORAGE_KEYS.replay, JSON.stringify(log));
    } catch (e) { console.warn('Failed to save replay:', e); }
}
