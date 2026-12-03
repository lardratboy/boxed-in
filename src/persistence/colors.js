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
import { STORAGE_KEYS } from './storage.js';

/** Default color for each key, as 0xRRGGBB. */
export const DEFAULT_COLOR_MAP = {
    'red': 0xff0000, 'green': 0x33cc00, 'blue': 0x0000ff,
    'yellow': 0xfffd00, 'magenta': 0xac00dc,
    'cyan': 0x00ddff, 'gray': 0xaaaaaa, 'orange': 0xeaaa04
};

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
    hexToInt(hex) { return parseInt(hex.replace('#', ''), 16); }
    intToHex(int) { return '#' + int.toString(16).padStart(6, '0'); }
}
