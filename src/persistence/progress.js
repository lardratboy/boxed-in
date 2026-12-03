/**
 * Lifetime progress: the awards and stats for the Collection panel, plus the lifetime
 * score, saved under localStorage 'boxedIn_goals'. The data half of the original
 * GoalsManager; the toast and panel rendering stay in the UI. Shape families are collected
 * separately (persistence/families.js).
 *
 * Saved shape: { shapes: { [awardKey]: { count, firstDate } }, stats: {...},
 * firstPlayed, lastPlayed }. load() fills in any award or stat missing from older saves.
 * A 0.9 save also has the 0.9 named shapes under `shapes`: they are kept as they are,
 * no longer counted (2.4), and read once to seed the families.
 */
import { AWARDS, spanAward } from '../core/awards.js';
import { STORAGE_KEYS } from './storage.js';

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

    getDefaultData() {
        const shapes = {};
        for (const key of Object.keys(this.awards)) shapes[key] = { count: 0, firstDate: null };
        return {
            shapes,
            stats: { totalCubesCleared: 0, totalMatches: 0, maxCombo: 0, boxedInBonuses: 0, tripleThreats: 0, smartMoves: 0, lineClears: 0, panelClears: 0, lifetimeScore: 0 },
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
}
