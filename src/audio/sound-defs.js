/**
 * Every sound effect: its key, the settings key of its on/off toggle, its Sounds panel
 * label, and its recipe. Recipes are the original RetroSoundManager._<key> methods,
 * moved verbatim with `this` as the `s` parameter and setTimeout as s.schedule.
 * Panel order is array order. Added since 0.9: record (2.7).
 *
 * @typedef {import('./sound-manager.js').RetroSoundManager} Synth
 * @typedef {{ key: string, settingsKey: string, label: string,
 *             play: (s: Synth, ...args: number[]) => void, previewArgs: number[] }} SoundDef
 */

/** @type {SoundDef[]} */
export const SOUND_DEFS = [
    {
        key: 'click', settingsKey: 'sndClick', label: 'Click', previewArgs: [],
        play(s) { s.playTone(150, 0.1, 'sine', 0.12); s.playTone(300, 0.1, 'square', 0.06); },
    },
    {
        key: 'swap', settingsKey: 'sndSwap', label: 'Swap', previewArgs: [],
        play(s) { s.playTone(440, 0.1, 'sine', 0.08); s.schedule(() => s.playTone(554, 0.1, 'sine', 0.08), 50); },
    },
    {
        key: 'match', settingsKey: 'sndMatch', label: 'Match', previewArgs: [],
        play(s) { s.playChord([523, 659, 784], 0.3, 'triangle', 0.07); },
    },
    {
        key: 'explode', settingsKey: 'sndExplode', label: 'Explode', previewArgs: [0, 3],
        /** @param {number} delay ms before the note @param {number} idx group index: picks the note */
        play(s, delay = 0, idx = 0) {
            const scale = [220, 247, 277, 311, 349, 392, 440, 494];
            s.schedule(() => s.playTone(scale[Math.min(idx, 7)], 0.4, 'triangle', 0.08), delay);
        },
    },
    {
        key: 'combo', settingsKey: 'sndCombo', label: 'Combo', previewArgs: [3],
        /** @param {number} level combo level: higher is higher-pitched */
        play(s, level) {
            const base = 440 + level * 100;
            s.playTone(base, 0.15, 'square', 0.1);
            s.schedule(() => s.playTone(base * 1.25, 0.15, 'square', 0.1), 80);
            s.schedule(() => s.playTone(base * 1.5, 0.2, 'square', 0.12), 160);
        },
    },
    {
        key: 'lineClear', settingsKey: 'sndLineClear', label: 'Line Clear', previewArgs: [],
        play(s) {
            s.playSweep(200, 800, 0.3, 'square', 0.12);
            s.schedule(() => s.playChord([523, 784, 1047, 1319], 0.4, 'triangle', 0.08), 150);
        },
    },
    {
        key: 'boxedIn', settingsKey: 'sndBoxedIn', label: 'Boxed In', previewArgs: [],
        play(s) {
            [880, 784, 659, 587].forEach((f, i) => s.schedule(() => s.playTone(f, 0.08, 'square', 0.08), i * 80));
            s.schedule(() => s.playTone(1047, 0.2, 'square', 0.15), 340);
        },
    },
    {
        key: 'smartMove', settingsKey: 'sndSmartMove', label: 'Smart Move', previewArgs: [],
        play(s) { s.playChord([262, 330, 392, 523], 0.8, 'triangle', 0.07); },
    },
    {
        key: 'invalidSwap', settingsKey: 'sndInvalidSwap', label: 'Invalid Swap', previewArgs: [],
        play(s) {
            s.playTone(150, 0.15, 'sawtooth', 0.12);
            s.schedule(() => s.playTone(120, 0.15, 'sawtooth', 0.1), 100);
        },
    },
    {
        key: 'goalDiscovered', settingsKey: 'sndGoalDiscovered', label: 'Goal Discovered', previewArgs: [],
        play(s) {
            [659, 784, 988].forEach((f, i) => s.schedule(() => s.playTone(f, 0.15, 'sine', 0.1), i * 100));
            s.schedule(() => s.playTone(1319, 0.3, 'triangle', 0.12), 300);
        },
    },
    {
        // A personal record (2.7): a rising fanfare that lands on a bright chord.
        key: 'record', settingsKey: 'sndRecord', label: 'New Record', previewArgs: [],
        play(s) {
            [523, 659, 784].forEach((f, i) => s.schedule(() => s.playTone(f, 0.1, 'square', 0.08), i * 90));
            s.schedule(() => s.playTone(1047, 0.25, 'square', 0.1), 270);
            s.schedule(() => s.playChord([1047, 1319, 1568], 0.6, 'triangle', 0.08), 450);
        },
    },
];

/** @type {Record<string, SoundDef>} */
export const SOUNDS_BY_KEY = Object.fromEntries(SOUND_DEFS.map(d => [d.key, d]));
