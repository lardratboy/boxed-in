/**
 * Lifetime progress: discovered shapes and stats for the Collection panel, plus the
 * lifetime score, saved under localStorage 'boxedIn_goals'. The data half of the
 * original GoalsManager, moved verbatim; the toast and panel rendering stay in the UI.
 *
 * Saved shape: { shapes: { [shapeKey]: { count, firstDate } }, stats: {...},
 * firstPlayed, lastPlayed }. load() fills in any shape or stat missing from older saves.
 */
import { SHAPES, classifyShape } from '../core/shapes.js';
import { STORAGE_KEYS } from './storage.js';

export class Progress {
    /** @param {Storage} [storage] */
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
        this.storageKey = STORAGE_KEYS.progress;
        this.shapes = SHAPES;
        this.data = this.load();
    }

    /**
     * Called when a shape (or a panel clear) is earned for the first time. No-op here;
     * the game overrides it to show a toast.
     * @param {string} shapeKey
     */
    onDiscover(shapeKey) {}

    getDefaultData() {
        const shapes = {};
        for (const key of Object.keys(this.shapes)) shapes[key] = { count: 0, firstDate: null };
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

    recordMatch(cubes) {
        const shape = classifyShape(cubes);
        if (!shape) return;

        const wasNew = this.data.shapes[shape].count === 0;
        this.data.shapes[shape].count++;
        if (!this.data.shapes[shape].firstDate) this.data.shapes[shape].firstDate = new Date().toISOString();
        this.data.stats.totalMatches++;
        this.data.stats.totalCubesCleared += cubes.length;
        this.save();

        if (wasNew) this.onDiscover(shape);
    }

    recordBoxedIn() { this.data.stats.boxedInBonuses++; this.save(); }

    recordTripleThreat() { this.data.stats.tripleThreats = (this.data.stats.tripleThreats || 0) + 1; this.save(); }

    recordSmartMove() { this.data.stats.smartMoves++; this.save(); }

    recordLineClears(count) { this.data.stats.lineClears += count; this.save(); }

    recordPanelClear() {
        this.data.stats.panelClears = (this.data.stats.panelClears || 0) + 1;
        const wasNew = this.data.shapes['panel-clear'].count === 0;
        this.data.shapes['panel-clear'].count++;
        if (!this.data.shapes['panel-clear'].firstDate) this.data.shapes['panel-clear'].firstDate = new Date().toISOString();
        this.save();
        if (wasNew) this.onDiscover('panel-clear');
    }

    updateMaxCombo(combo) { if (combo > this.data.stats.maxCombo) { this.data.stats.maxCombo = combo; this.save(); } }

    getSortedGoals(sortBy = 'count') {
        const goals = Object.entries(this.data.shapes).map(([key, data]) => ({
            key, ...this.shapes[key], count: data.count, firstDate: data.firstDate
        }));

        if (sortBy === 'count') goals.sort((a, b) => b.count - a.count);
        else if (sortBy === 'date') goals.sort((a, b) => {
            if (!a.firstDate && !b.firstDate) return 0;
            if (!a.firstDate) return 1;
            if (!b.firstDate) return -1;
            return new Date(b.firstDate) - new Date(a.firstDate);
        });
        else if (sortBy === 'name') goals.sort((a, b) => a.name.localeCompare(b.name));
        return goals;
    }
}

