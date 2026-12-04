/**
 * The Effects panel: game speed, spinning cubes, particle density, text popups, starfield
 * and match flash, and a reset. The original handlers, moved verbatim.
 *
 * Reduce Motion (2.11, ui/motion.js) cycles Auto, On and Off; Auto says what the system chose.
 * While motion is reduced, Spinning Cubes and Particles read Off and cannot be changed: their
 * saved choices come back when motion is no longer reduced.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { SPEED_MAP } from '../../config.js';
import { setupButton, showOverlay, hideOverlay } from '../dom.js';
import { REDUCE_MOTION_CHOICES } from '../motion.js';

/** Defaults restored by the panel's Reset button, with their settings keys. */
const EFFECT_DEFAULTS = [
    ['gameSpeed', 'flairGameSpeed', 'normal'],
    ['spinningCubes', 'flairSpinningCubes', false],
    ['particleDensity', 'flairParticleDensity', 'normal'],
    ['textPopups', 'flairTextPopups', true],
    ['starfield', 'flairStarfield', true],
    ['matchFlash', 'flairMatchFlash', true],
    ['reduceMotion', 'reduceMotion', 'auto'],
];

/** Why Spinning Cubes and Particles are off while motion is reduced. */
const HELD_BY_REDUCED_MOTION = 'Off while Reduce Motion is on';

/** Show a toggle as forced off (motion reduced) or as its own choice. */
function holdOff(btn, held) {
    btn.disabled = held;
    btn.title = held ? HELD_BY_REDUCED_MOTION : '';
    if (held) { btn.textContent = 'Off'; btn.classList.add('off'); }
}

/** @param {UiContext} ctx */
export function setupEffectsPanel({ state, sound, settings, effects: flairSettings, starfield, motion }) {
    function refreshEffectsPanel() {
        // Reduce Motion
        const motionBtn = document.getElementById('toggle-reduce-motion');
        const choice = flairSettings.reduceMotion;
        motionBtn.textContent = choice === 'on' ? 'On' : choice === 'off' ? 'Off'
            : `Auto (${motion.systemReduces() ? 'On' : 'Off'})`;
        motionBtn.classList.toggle('off', !flairSettings.motionReduced);
        motionBtn.title = 'Auto follows your system\'s reduced-motion setting';

        // Game Speed
        const speedBtn = document.getElementById('toggle-game-speed');
        const speedLabels = { fast: 'Fast', normal: 'Normal', relaxed: 'Relaxed' };
        speedBtn.textContent = speedLabels[flairSettings.gameSpeed] || 'Normal';
        speedBtn.classList.toggle('off', false);

        // Spinning Cubes
        const spinBtn = document.getElementById('toggle-spinning');
        spinBtn.textContent = flairSettings.spinningCubes ? 'On' : 'Off';
        spinBtn.classList.toggle('off', !flairSettings.spinningCubes);
        holdOff(spinBtn, flairSettings.motionReduced);

        // Particles
        const partBtn = document.getElementById('toggle-particles');
        const partLabels = { low: 'Low', normal: 'Normal', high: 'High' };
        partBtn.textContent = partLabels[flairSettings.particleDensity] || 'Normal';
        partBtn.classList.toggle('off', false);
        holdOff(partBtn, flairSettings.motionReduced);

        // Text Popups
        const popBtn = document.getElementById('toggle-popups');
        popBtn.textContent = flairSettings.textPopups ? 'On' : 'Off';
        popBtn.classList.toggle('off', !flairSettings.textPopups);

        // Starfield
        const starBtn = document.getElementById('toggle-starfield');
        starBtn.textContent = flairSettings.starfield ? 'On' : 'Off';
        starBtn.classList.toggle('off', !flairSettings.starfield);

        // Match Flash
        const flashBtn = document.getElementById('toggle-match-flash');
        flashBtn.textContent = flairSettings.matchFlash ? 'On' : 'Off';
        flashBtn.classList.toggle('off', !flairSettings.matchFlash);
    }

    setupButton('settings-effects-btn', () => {
        state.select(null);
        refreshEffectsPanel();
        showOverlay('effects-overlay');
    });
    document.getElementById('effects-close').onclick = () => hideOverlay('effects-overlay');
    document.getElementById('effects-overlay').onclick = e => { if (e.target.id === 'effects-overlay') hideOverlay('effects-overlay'); };

    setupButton('toggle-game-speed', () => {
        const cycle = { fast: 'normal', normal: 'relaxed', relaxed: 'fast' };
        flairSettings.gameSpeed = cycle[flairSettings.gameSpeed] || 'normal';
        settings.set('flairGameSpeed', flairSettings.gameSpeed);
        state.gameSpeed = SPEED_MAP[flairSettings.gameSpeed];
        refreshEffectsPanel();
        sound.click();
    });

    setupButton('toggle-reduce-motion', () => {
        const i = REDUCE_MOTION_CHOICES.indexOf(flairSettings.reduceMotion);
        flairSettings.reduceMotion = REDUCE_MOTION_CHOICES[(i + 1) % REDUCE_MOTION_CHOICES.length];
        settings.set('reduceMotion', flairSettings.reduceMotion);
        motion.update();
        refreshEffectsPanel();
        sound.click();
    });

    setupButton('toggle-spinning', () => {
        if (flairSettings.motionReduced) return; // held off (a touch reaches a disabled button)
        flairSettings.spinningCubes = !flairSettings.spinningCubes;
        settings.set('flairSpinningCubes', flairSettings.spinningCubes);
        refreshEffectsPanel();
        sound.click();
    });

    setupButton('toggle-particles', () => {
        if (flairSettings.motionReduced) return;
        const cycle = { low: 'normal', normal: 'high', high: 'low' };
        flairSettings.particleDensity = cycle[flairSettings.particleDensity] || 'normal';
        settings.set('flairParticleDensity', flairSettings.particleDensity);
        refreshEffectsPanel();
        sound.click();
    });

    setupButton('toggle-popups', () => {
        flairSettings.textPopups = !flairSettings.textPopups;
        settings.set('flairTextPopups', flairSettings.textPopups);
        refreshEffectsPanel();
        sound.click();
    });

    setupButton('toggle-starfield', () => {
        flairSettings.starfield = !flairSettings.starfield;
        settings.set('flairStarfield', flairSettings.starfield);
        starfield.visible = flairSettings.starfield;
        refreshEffectsPanel();
        sound.click();
    });

    setupButton('toggle-match-flash', () => {
        flairSettings.matchFlash = !flairSettings.matchFlash;
        settings.set('flairMatchFlash', flairSettings.matchFlash);
        refreshEffectsPanel();
        sound.click();
    });

    document.getElementById('effects-reset').onclick = () => {
        for (const [key, , value] of EFFECT_DEFAULTS) flairSettings[key] = value;
        for (const [, settingsKey, value] of EFFECT_DEFAULTS) settings.set(settingsKey, value);
        state.gameSpeed = SPEED_MAP.normal;
        starfield.visible = true;
        motion.update();
        refreshEffectsPanel();
        sound.click();
    };
}
