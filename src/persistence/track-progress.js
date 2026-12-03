/**
 * Progress tracking: records live play (clicked, not a replay) into the lifetime stats,
 * awards and shape families by listening to turn events. Mirrors the original
 * processMatches's goalsManager calls, plus the families (2.4), the personal records (2.7) and
 * the level (2.8).
 *
 * Subscribe this after the combo HUD (on CHAIN_END the HUD reads the previous best
 * combo before updateMaxCombo raises it) and after audio/game-sounds.js (a discovered
 * shape's jingle follows the match sound).
 */
import { EVENTS } from '../game/events.js';
import { celebrates } from './progress.js';

/**
 * @param {import('../game/events.js').Emitter} events
 * @param {import('./progress.js').Progress} progress
 * @param {import('./families.js').FamilyCollection} [families]
 */
export function trackProgress(events, progress, families) {
    const live = (e) => e.interacted && !e.replaying;

    events.on(EVENTS.ROUND, (e) => {
        if (!live(e)) return;
        for (const group of e.groups) {
            progress.recordMatch(group);
            families?.record(group);
        }
    });

    events.on(EVENTS.BONUS, (e) => {
        if (!live(e)) return;
        if (e.type === 'boxedIn') progress.recordBoxedIn();
        else if (e.type === 'tripleThreat') progress.recordTripleThreat();
        else if (e.type === 'smartMove') progress.recordSmartMove();
        else if (e.type === 'lineClear') progress.recordLineClears(e.count);
        else if (e.type === 'panelClear') progress.recordPanelClear();
    });

    // The move's records are read before they are raised, then saved with the lifetime score.
    events.on(EVENTS.CHAIN_END, (e) => {
        if (!live(e)) return;
        const move = { points: e.movePoints, chain: e.comboLevel, cubes: e.cubesCleared };
        const beaten = e.cubesCleared > 0 ? progress.beatenRecords(move) : [];
        progress.updateMaxCombo(e.comboLevel);
        let rise = null;
        if (e.cubesCleared > 0) {
            progress.updateMoveRecords(move);
            progress.data.stats.lifetimeScore = e.score;
            rise = progress.updateLevel();
            progress.save();
        }
        const celebrated = beaten.filter(celebrates);
        if (celebrated.length) progress.onRecord(celebrated);
        if (rise) progress.onLevelUp(rise);
    });

    // A live chain cancelled by a new game keeps the bonuses it scored: save the score.
    events.on(EVENTS.CHAIN_CANCEL, (e) => {
        if (!live(e) || e.score === progress.data.stats.lifetimeScore) return;
        progress.data.stats.lifetimeScore = e.score;
        const rise = progress.updateLevel();
        progress.save();
        if (rise) progress.onLevelUp(rise);
    });
}
