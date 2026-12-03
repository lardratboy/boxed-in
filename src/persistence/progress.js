/**
 * Lifetime progress: the awards and stats for the Collection panel, plus the lifetime
 * score, saved under localStorage 'boxedIn_goals'. The data half of the original
 * GoalsManager; the toast and panel rendering stay in the UI. Shape families are collected
 * separately (persistence/families.js).
 *
 * Saved shape: { shapes: { [awardKey]: { count, firstDate } }, stats: {...},
 * firstPlayed, lastPlayed }. load() fills in any award or stat missing from older saves.
 * Stats added since 0.9: bestMovePoints and bestMoveCubes (2.7), which with maxCombo are the
 * personal records. A 0.9 save starts them at 0: its best single move was never kept. And level
 * (2.8): the level the lifetime score has reached. It never goes down (replay's Play From Here can
 * take the score back a little), and a save without it starts at the level its score has earned.
 * A 0.9 save also has the 0.9 named shapes under `shapes`: they are kept as they are,
 * no longer counted (2.4), and read once to seed the families.
 */
import { RECORDS } from '../config.js';
import { AWARDS, spanAward } from '../core/awards.js';
import { levelFor } from '../core/levels.js';
import { STORAGE_KEYS } from './storage.js';

/**
 * The personal records (2.7): each is the best single move by one measure, saved under its
 * stats key. Order is the order they are shown in.
 * @type {{ key: 'bestMovePoints'|'maxCombo'|'bestMoveCubes', of: 'points'|'chain'|'cubes' }[]}
 */
export const RECORD_STATS = [
    { key: 'bestMovePoints', of: 'points' },
    { key: 'maxCombo', of: 'chain' },
    { key: 'bestMoveCubes', of: 'cubes' },
];

/**
 * @typedef {{ points: number, chain: number, cubes: number }} Move
 *   what one move scored, how many rounds its chain had, and how many cubes it cleared
 * @typedef {{ key: string, value: number, previous: number }} BeatenRecord  a record a move beat
 */

/** Whether beating this record is worth a celebration (RECORDS.celebrateFrom). @param {BeatenRecord} record */
export const celebrates = (record) => record.previous >= RECORDS.celebrateFrom[record.key];

export class Progress {
    /** @param {Storage} [storage] */
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
        this.storageKey = STORAGE_KEYS.progress;
        this.awards = AWARDS;
        this.data = this.load();
    }

    /**
     * Called when an award is earned for the first time. No-op here; the game overrides it
     * to show a toast.
     * @param {string} awardKey
     */
    onDiscover(awardKey) {}

    /**
     * Called when a move beats records worth celebrating (celebrates()). No-op here; the game
     * overrides it to show the celebration.
     * @param {BeatenRecord[]} records
     */
    onRecord(records) {}

    /**
     * Called when the lifetime score raises the level. No-op here; the game overrides it to
     * announce the level and what it unlocks.
     * @param {{ from: number, to: number }} rise
     */
    onLevelUp(rise) {}

    /**
     * Raise the level to what the lifetime score has earned (it never goes down). Does not save:
     * the caller saves with the lifetime score.
     * @returns {{ from: number, to: number } | null} the rise, if any
     */
    updateLevel() {
        const stats = this.data.stats;
        const to = levelFor(stats.lifetimeScore || 0);
        if (to <= stats.level) return null;
        const rise = { from: stats.level, to };
        stats.level = to;
        return rise;
    }

    getDefaultData() {
        const shapes = {};
        for (const key of Object.keys(this.awards)) shapes[key] = { count: 0, firstDate: null };
        return {
            shapes,
            stats: { totalCubesCleared: 0, totalMatches: 0, maxCombo: 0, boxedInBonuses: 0, tripleThreats: 0, smartMoves: 0, lineClears: 0, panelClears: 0, lifetimeScore: 0, bestMovePoints: 0, bestMoveCubes: 0, level: 1 },
            firstPlayed: new Date().toISOString(),
            lastPlayed: new Date().toISOString()
        };
    }

    load() {
        try {
            const saved = this.storage.getItem(this.storageKey);
            if (saved) {
                const data = JSON.parse(saved);
                const defaults = this.getDefaultData();
                for (const key of Object.keys(defaults.shapes)) {
                    if (!data.shapes[key]) data.shapes[key] = defaults.shapes[key];
                }
                for (const key of Object.keys(defaults.stats)) {
                    if (data.stats[key] === undefined) data.stats[key] = defaults.stats[key];
                }
                data.stats.level = Math.max(data.stats.level, levelFor(data.stats.lifetimeScore || 0));
                return data;
            }
        } catch (e) { console.warn('Failed to load goals:', e); }
        return this.getDefaultData();
    }

    save() {
        try {
            this.data.lastPlayed = new Date().toISOString();
            this.storage.setItem(this.storageKey, JSON.stringify(this.data));
        } catch (e) { console.warn('Failed to save goals:', e); }
    }

    reset() { this.data = this.getDefaultData(); this.save(); }

    /**
     * Count a matched group in the stats, and its award if it spans walls. Every match
     * counts (0.9 skipped the ones whose shape it did not recognize).
     * @param {import('../core/adjacency.js').GridCell[]} cubes
     */
    recordMatch(cubes) {
        this.data.stats.totalMatches++;
        this.data.stats.totalCubesCleared += cubes.length;
        const award = spanAward(cubes);
        const wasNew = award !== null && this.countAward(award);
        this.save();
        if (wasNew) this.onDiscover(award);
    }

    /** @param {string} key @returns {boolean} whether this was the first time */
    countAward(key) {
        const entry = this.data.shapes[key];
        const wasNew = entry.count === 0;
        entry.count++;
        if (!entry.firstDate) entry.firstDate = new Date().toISOString();
        return wasNew;
    }

    recordBoxedIn() { this.data.stats.boxedInBonuses++; this.save(); }

    recordTripleThreat() { this.data.stats.tripleThreats = (this.data.stats.tripleThreats || 0) + 1; this.save(); }

    recordSmartMove() { this.data.stats.smartMoves++; this.save(); }

    recordLineClears(count) { this.data.stats.lineClears += count; this.save(); }

    recordPanelClear() {
        this.data.stats.panelClears = (this.data.stats.panelClears || 0) + 1;
        const wasNew = this.countAward('panel-clear');
        this.save();
        if (wasNew) this.onDiscover('panel-clear');
    }

    updateMaxCombo(combo) { if (combo > this.data.stats.maxCombo) { this.data.stats.maxCombo = combo; this.save(); } }

    /** The records a move beats, with the values they had before. Changes nothing. @param {Move} move @returns {BeatenRecord[]} */
    beatenRecords(move) {
        const stats = this.data.stats;
        return RECORD_STATS.filter(r => move[r.of] > (stats[r.key] || 0))
            .map(r => ({ key: r.key, value: move[r.of], previous: stats[r.key] || 0 }));
    }

    /**
     * Raise the best move's points and cubes to this move's, where it beat them. Does not save:
     * the caller saves with the lifetime score. (maxCombo is raised by updateMaxCombo, as in 0.9.)
     * @param {Move} move
     */
    updateMoveRecords(move) {
        const stats = this.data.stats;
        stats.bestMovePoints = Math.max(stats.bestMovePoints || 0, move.points);
        stats.bestMoveCubes = Math.max(stats.bestMoveCubes || 0, move.cubes);
    }
}
