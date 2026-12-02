/**
 * Cube colors, customizable in the Colors panel, saved under localStorage
 * 'boxedIn_colors' as { colors: { [colorKey]: 0xRRGGBB } }. Moved verbatim from the
 * original; only the storage is injectable.
 *
 * Note: save() does not catch storage errors (the other managers do); kept for parity.
 */
import { COLOR_KEYS } from '../config.js';
import { STORAGE_KEYS } from './storage.js';

/** Default color for each key, as 0xRRGGBB. */
export const DEFAULT_COLOR_MAP = {
    'red': 0xff0000, 'green': 0x33cc00, 'blue': 0x0000ff,
    'yellow': 0xfffd00, 'magenta': 0xac00dc,
    'cyan': 0x00ddff, 'gray': 0xaaaaaa, 'orange': 0xeaaa04
};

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
        try {
            const saved = this.storage.getItem(this.storageKey);
            if (saved) return { ...this.getDefaultData(), ...JSON.parse(saved) };
        } catch (e) {}
        return this.getDefaultData();
    }

    save() { this.storage.setItem(this.storageKey, JSON.stringify(this.data)); }
    reset() { this.data = this.getDefaultData(); this.save(); }
    getColor(key) { return this.data.colors[key]; }
    setColor(key, hex) { this.data.colors[key] = hex; }
    getColorMap() { return { ...this.data.colors }; }
    hexToInt(hex) { return parseInt(hex.replace('#', ''), 16); }
    intToHex(int) { return '#' + int.toString(16).padStart(6, '0'); }
}
