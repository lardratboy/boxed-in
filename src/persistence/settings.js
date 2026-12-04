/**
 * Player preferences (Settings, Effects and Sounds panels), saved under
 * localStorage 'boxedIn_settings'. Moved verbatim from the original; only the storage
 * is injectable. Keys are part of players' saved data: never rename them.
 * Added since 0.9 (a save without them loads their default): howToPlaySeen (2.6), sndRecord (2.7),
 * cubeStyle and starfieldStyle (2.8: the chosen rewards, core/rewards.js ids), reduceMotion (2.11).
 * Removed since 0.9 (dropped when a save is loaded, so the next save leaves them out): see
 * REMOVED_SETTINGS.
 */
import { STORAGE_KEYS } from './storage.js';

/**
 * Settings that 0.9 saved and the game no longer has. flairEnabled (removed in 2.9) was loaded
 * into the Effects object but never read by anything.
 */
export const REMOVED_SETTINGS = ['flairEnabled'];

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
            sndGoalDiscovered: true,
            sndRecord: true,
            howToPlaySeen: false, // the how-to-play screen was closed once (it opens at load until then)
            cubeStyle: 'classic', // the chosen Cube Style reward (used only while unlocked)
            starfieldStyle: 'classic', // the chosen Starfield reward (used only while unlocked)
            reduceMotion: 'auto' // Effects › Reduce Motion: 'auto' (the system's choice), 'on' or 'off' (ui/motion.js)
        };
    }

    load() {
        try {
            const saved = this.storage.getItem(this.storageKey);
            if (saved) {
                const parsed = JSON.parse(saved);
                // Merge with defaults to handle any new settings
                const data = { ...this.getDefaultData(), ...parsed };
                for (const key of REMOVED_SETTINGS) delete data[key];
                return data;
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

/**
 * The Effects settings as one live object (the original flairSettings): the render and UI
 * modules read it every time, and the Effects panel changes it and saves each change.
 * @param {SettingsManager} settings
 * @returns {import('../ui/panels/context.js').Effects}
 */
export function loadEffects(settings) {
    return {
        spinningCubes: settings.get('flairSpinningCubes'),
        particleDensity: settings.get('flairParticleDensity'),
        gameSpeed: settings.get('flairGameSpeed'),
        textPopups: settings.get('flairTextPopups'),
        starfield: settings.get('flairStarfield'),
        matchFlash: settings.get('flairMatchFlash'),
        reduceMotion: settings.get('reduceMotion'),
        motionReduced: false // set from reduceMotion and the system by ui/motion.js
    };
}

/**
 * The game rules and symbols as one live object: the board, the turn and the renderer read
 * it, and the Settings panel changes it. The colors in play are the first colorCount colors.
 * @param {SettingsManager} settings @param {string[]} allColorKeys
 * @returns {import('../ui/panels/context.js').GameSettings}
 */
export function loadGameSettings(settings, allColorKeys) {
    const colorCount = settings.get('colorCount');
    return {
        colorCount,
        activeColorKeys: allColorKeys.slice(0, colorCount),
        usingNumbers: settings.get('usingNumbers'),
        swapMode: settings.get('swapMode'),
        minMatchSize: settings.get('minMatchSize'),
    };
}
