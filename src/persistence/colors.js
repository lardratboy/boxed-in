/**
 * Cube colors, customizable in the Colors panel, saved under localStorage
 * 'boxedIn_colors' as { colors: { [colorKey]: 0xRRGGBB } }. Moved from the original; the
 * storage is injectable.
 *
 * The key order of the color map is the play order (the color count takes the first N), so a
 * saved map keeps its order.
 *
 * Fixed in 2.3: save() catches storage errors, as the other managers do, and load() checks each
 * saved color: one that is not 0x000000-0xFFFFFF loads as its default, a missing one is added
 * (after the saved ones, in default order) and an unknown key is dropped. The original let a
 * saved map replace the defaults wholesale, so a missing color loaded as undefined.
 */
import { COLOR_KEYS } from '../config.js';
import { CLASSIC_COLORS } from '../core/rewards.js';
import { STORAGE_KEYS } from './storage.js';

/** Default color for each key, as 0xRRGGBB: the Classic palette (core/rewards.js). */
export const DEFAULT_COLOR_MAP = CLASSIC_COLORS;

/** A color as saved: an integer 0xRRGGBB. */
const isColor = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffff;

export class ColorManager {
    /** @param {Storage} [storage] */
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
        this.storageKey = STORAGE_KEYS.colors;
        this.colorNames = [...COLOR_KEYS];
        this.data = this.load();
    }

    getDefaultData() {
        const colors = {};
        for (const key of this.colorNames) colors[key] = DEFAULT_COLOR_MAP[key];
        return { colors };
    }

    load() {
        let saved = null;
        try { saved = JSON.parse(this.storage.getItem(this.storageKey))?.colors; } catch (e) {}
        if (!saved || typeof saved !== 'object') return this.getDefaultData();
        const colors = {};
        for (const key of Object.keys(saved)) {
            if (this.colorNames.includes(key)) colors[key] = isColor(saved[key]) ? saved[key] : DEFAULT_COLOR_MAP[key];
        }
        for (const key of this.colorNames) {
            if (!(key in colors)) colors[key] = DEFAULT_COLOR_MAP[key];
        }
        return { colors };
    }

    save() {
        try {
            this.storage.setItem(this.storageKey, JSON.stringify(this.data));
        } catch (e) {
            console.warn('Failed to save colors:', e);
        }
    }
    reset() { this.data = this.getDefaultData(); this.save(); }
    getColor(key) { return this.data.colors[key]; }
    setColor(key, hex) { this.data.colors[key] = hex; }
    getColorMap() { return { ...this.data.colors }; }
    /** Set every color from a palette (core/rewards.js) and save. @param {Record<string, number>} colors */
    applyPalette(colors) {
        for (const key of this.colorNames) if (isColor(colors[key])) this.data.colors[key] = colors[key];
        this.save();
    }
    /** Whether the colors are exactly a palette's. @param {Record<string, number>} colors */
    matches(colors) { return this.colorNames.every(key => this.data.colors[key] === colors[key]); }
    hexToInt(hex) { return parseInt(hex.replace('#', ''), 16); }
    intToHex(int) { return '#' + int.toString(16).padStart(6, '0'); }
}
