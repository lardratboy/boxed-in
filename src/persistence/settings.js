/**
 * Player preferences (Settings, Effects and Sounds panels), saved under
 * localStorage 'boxedIn_settings'. Moved verbatim from the original; only the storage
 * is injectable. Keys are part of players' saved data: never rename them.
 */
import { STORAGE_KEYS } from './storage.js';

export class SettingsManager {
    /** @param {Storage} [storage] */
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
        this.storageKey = STORAGE_KEYS.settings;
        this.data = this.load();
    }

    getDefaultData() {
        return {
            soundEnabled: true,
            usingNumbers: false,
            swapMode: 'moore',
            minMatchSize: 4,
            colorCount: 6,
            flairEnabled: false,
            flairSpinningCubes: false,
            flairParticleDensity: 'normal',
            flairGameSpeed: 'normal',
            flairTextPopups: true,
            flairStarfield: true,
            flairMatchFlash: true,
            sndClick: true,
            sndSwap: true,
            sndMatch: true,
            sndExplode: true,
            sndCombo: true,
            sndLineClear: true,
            sndBoxedIn: true,
            sndSmartMove: true,
            sndInvalidSwap: true,
            sndGoalDiscovered: true
        };
    }

    load() {
        try {
            const saved = this.storage.getItem(this.storageKey);
            if (saved) {
                const parsed = JSON.parse(saved);
                // Merge with defaults to handle any new settings
                return { ...this.getDefaultData(), ...parsed };
            }
        } catch (e) { console.warn('Failed to load settings:', e); }
        return this.getDefaultData();
    }

    save() {
        try {
            this.storage.setItem(this.storageKey, JSON.stringify(this.data));
        } catch (e) { console.warn('Failed to save settings:', e); }
    }

    get(key) { return this.data[key]; }

    set(key, value) {
        this.data[key] = value;
        this.save();
    }
}
