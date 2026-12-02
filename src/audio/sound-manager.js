/**
 * The synth: a Web Audio context with a master gain, and the tone, sweep and chord
 * primitives the recipes in sound-defs.js play. The original RetroSoundManager, moved
 * verbatim apart from the recipes and two injectable dependencies (for tests).
 *
 * `enabled` is the master switch (Settings > Sound); `toggles` turns single sounds off.
 */
import { SOUND_DEFS, SOUNDS_BY_KEY } from './sound-defs.js';

/** Volume of everything, applied by the master gain node. */
const MASTER_VOLUME = 0.25;

export class RetroSoundManager {
    /**
     * @param {{ AudioContextClass?: new () => AudioContext,
     *           schedule?: (fn: () => void, ms: number) => unknown }} [deps]
     *   default to the browser's AudioContext and setTimeout
     */
    constructor({ AudioContextClass, schedule = (fn, ms) => setTimeout(fn, ms) } = {}) {
        this.AudioContextClass = AudioContextClass;
        this.schedule = schedule;
        this.audioContext = null;
        this.masterGain = null;
        this.enabled = true;
        this.toggles = {}; // Per-sound toggles, keyed by sound name
        this.initAudio();
    }

    initAudio() {
        try {
            const Ctx = this.AudioContextClass || globalThis.AudioContext || globalThis.webkitAudioContext;
            this.audioContext = new Ctx();
            this.masterGain = this.audioContext.createGain();
            this.masterGain.gain.value = MASTER_VOLUME;
            this.masterGain.connect(this.audioContext.destination);
        } catch (e) {
            console.warn('Web Audio API not supported');
            this.enabled = false;
        }
    }

    /** Browsers start audio suspended until a user gesture; call this from one. */
    resume() {
        if (this.audioContext?.state === 'suspended') this.audioContext.resume();
    }

    setEnabled(v) { this.enabled = v; }
    isEnabled() { return this.enabled; }
    canPlay(name) { return this.toggles[name] !== false; }

    /**
     * Apply saved settings: the master switch and every per-sound toggle (missing = on).
     * @param {(key: string) => any} get  e.g. settingsManager.get
     */
    loadSettings(get) {
        this.setEnabled(get('soundEnabled'));
        SOUND_DEFS.forEach(s => {
            this.toggles[s.key] = get(s.settingsKey) !== false;
        });
    }

    playTone(freq, dur, wave = 'square', vol = 0.1) {
        if (!this.enabled || !this.audioContext) return;
        if (this.audioContext.state === 'suspended') return;

        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();
        const now = this.audioContext.currentTime;

        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start();
        osc.stop(now + dur);
    }

    playSweep(startFreq, endFreq, dur, wave = 'sawtooth', vol = 0.12) {
        if (!this.enabled || !this.audioContext) return;
        if (this.audioContext.state === 'suspended') return;

        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();
        const now = this.audioContext.currentTime;

        osc.type = wave;
        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start();
        osc.stop(now + dur);
    }

    /** Notes 50 ms apart, starting on the next tick. */
    playChord(freqs, dur, wave = 'square', vol = 0.06) {
        freqs.forEach((f, i) => this.schedule(() => this.playTone(f, dur, wave, vol), i * 50));
    }

    /** Play a sound by key unless its toggle is off. @param {string} name @param {...number} args */
    play(name, ...args) {
        if (this.canPlay(name)) SOUNDS_BY_KEY[name].play(this, ...args);
    }

    // Public API — respects per-sound toggles
    click() { this.play('click'); }
    swap() { this.play('swap'); }
    match() { this.play('match'); }
    explode(delay = 0, idx = 0) { this.play('explode', delay, idx); }
    combo(level) { this.play('combo', level); }
    lineClear() { this.play('lineClear'); }
    boxedIn() { this.play('boxedIn'); }
    smartMove() { this.play('smartMove'); }
    invalidSwap() { this.play('invalidSwap'); }
    goalDiscovered() { this.play('goalDiscovered'); }

    /**
     * Preview — always plays (bypasses toggle and the master switch), used by the Sounds
     * panel. The bypass only lasts for this call, so notes a recipe schedules for later
     * still obey the master switch (as in the original).
     * @param {string} name
     */
    preview(name) {
        const wasEnabled = this.enabled;
        this.enabled = true;
        this.resume();
        const def = SOUNDS_BY_KEY[name];
        if (def) def.play(this, ...def.previewArgs);
        this.enabled = wasEnabled;
    }
}
