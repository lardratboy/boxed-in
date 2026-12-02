/**
 * The Colors panel: a picker per cube color; Apply saves and redraws, Reset restores the
 * defaults. The original handlers, moved verbatim.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { COLOR_LETTERS } from '../../config.js';
import { setupButton } from '../dom.js';

/** @param {UiContext} ctx */
export function setupColorsPanel({ state, colors: colorManager, cubeRenderer, gameSettings }) {
    function populateColorsPanel() {
        const list = document.getElementById('colors-list');
        list.innerHTML = '';
        colorManager.colorNames.forEach(key => {
            const hex = colorManager.intToHex(colorManager.getColor(key));
            const item = document.createElement('div');
            item.className = 'color-item';
            item.innerHTML = `<span class="color-label" style="color:${hex}">${COLOR_LETTERS[key]}</span><input type="color" value="${hex}" data-key="${key}">`;
            item.querySelector('input').onchange = (e) => { colorManager.setColor(key, colorManager.hexToInt(e.target.value)); };
            list.appendChild(item);
        });
    }

    setupButton('settings-colors-btn', () => { state.select(null); document.getElementById('colors-overlay').classList.add('visible'); document.getElementById('colors-overlay').style.display='flex'; populateColorsPanel(); });
    document.getElementById('colors-close').onclick = () => document.getElementById('colors-overlay').classList.remove('visible');
    document.getElementById('colors-apply').onclick = () => { colorManager.save(); cubeRenderer.updateTextures(gameSettings.usingNumbers); document.getElementById('colors-overlay').classList.remove('visible'); };
    document.getElementById('colors-reset').onclick = () => { colorManager.reset(); cubeRenderer.updateTextures(gameSettings.usingNumbers); populateColorsPanel(); };
}
