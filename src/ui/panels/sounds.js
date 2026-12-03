/**
 * The Sounds panel: preview and toggle each sound, or all at once. The original
 * handlers, moved; rows are built with createElement (2.3).
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { SOUND_DEFS } from '../../audio/sound-defs.js';
import { el, setupButton, showOverlay, hideOverlay } from '../dom.js';

/** @param {UiContext} ctx */
export function setupSoundsPanel({ state, sound: soundManager, settings }) {
    function populateSoundsPanel() {
        const list = document.getElementById('sounds-list');
        list.replaceChildren();
        SOUND_DEFS.forEach(s => {
            const on = soundManager.toggles[s.key] !== false;
            const previewBtn = el('button', { className: 'sound-preview', text: '▶', attrs: { 'data-sound': s.key, title: 'Preview' } });
            const toggleBtn = el('button', { className: on ? 'sound-toggle' : 'sound-toggle off', text: on ? 'On' : 'Off', attrs: { 'data-sound': s.key } });
            const row = el('div', { className: 'sound-row' }, [el('span', { className: 'sound-name', text: s.label }), previewBtn, toggleBtn]);
            // Preview button
            previewBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                soundManager.preview(s.key);
            });
            previewBtn.addEventListener('touchend', (e) => {
                e.preventDefault(); e.stopPropagation();
                soundManager.preview(s.key);
            });
            // Toggle button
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
