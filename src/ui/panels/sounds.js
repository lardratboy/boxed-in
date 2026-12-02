/**
 * The Sounds panel: preview and toggle each sound, or all at once. The original
 * handlers, moved verbatim.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { SOUND_DEFS } from '../../audio/sound-defs.js';
import { setupButton, showOverlay, hideOverlay } from '../dom.js';

/** @param {UiContext} ctx */
export function setupSoundsPanel({ state, sound: soundManager, settings }) {
    function populateSoundsPanel() {
        const list = document.getElementById('sounds-list');
        list.innerHTML = '';
        SOUND_DEFS.forEach(s => {
            const on = soundManager.toggles[s.key] !== false;
            const row = document.createElement('div');
            row.className = 'sound-row';
            row.innerHTML = `
            <span class="sound-name">${s.label}</span>
            <button class="sound-preview" data-sound="${s.key}" title="Preview">▶</button>
            <button class="sound-toggle ${on ? '' : 'off'}" data-sound="${s.key}">${on ? 'On' : 'Off'}</button>
        `;
            // Preview button
            row.querySelector('.sound-preview').addEventListener('click', (e) => {
                e.stopPropagation();
                soundManager.preview(s.key);
            });
            row.querySelector('.sound-preview').addEventListener('touchend', (e) => {
                e.preventDefault(); e.stopPropagation();
                soundManager.preview(s.key);
            });
            // Toggle button
            const toggleBtn = row.querySelector('.sound-toggle');
            const toggleHandler = (e) => {
                e.stopPropagation();
                const newState = !soundManager.toggles[s.key];
                soundManager.toggles[s.key] = newState;
                settings.set(s.settingsKey, newState);
                toggleBtn.textContent = newState ? 'On' : 'Off';
                toggleBtn.classList.toggle('off', !newState);
            };
            toggleBtn.addEventListener('click', toggleHandler);
            toggleBtn.addEventListener('touchend', (e) => { e.preventDefault(); toggleHandler(e); });
            list.appendChild(row);
        });
    }

    setupButton('settings-sounds-btn', () => {
        state.select(null);
        populateSoundsPanel();
        showOverlay('sounds-overlay');
        soundManager.resume();
    });
    document.getElementById('sounds-close').onclick = () => hideOverlay('sounds-overlay');
    document.getElementById('sounds-overlay').onclick = e => { if (e.target.id === 'sounds-overlay') hideOverlay('sounds-overlay'); };

    const setAll = (on) => SOUND_DEFS.forEach(s => {
        soundManager.toggles[s.key] = on;
        settings.set(s.settingsKey, on);
    });
    document.getElementById('sounds-all-on').onclick = () => {
        setAll(true);
        populateSoundsPanel();
        soundManager.click();
    };
    document.getElementById('sounds-all-off').onclick = () => {
        setAll(false);
        populateSoundsPanel();
    };
}
