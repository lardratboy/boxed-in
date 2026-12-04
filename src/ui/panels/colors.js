/**
 * The Colors panel: a picker per cube color; Apply saves and redraws, Reset restores the
 * defaults. The original handlers, moved; rows are built with createElement (2.3).
 * Colorblind-safe (2.11) sets the colorblind-safe palette (core/rewards.js) at once, like Reset.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { COLOR_LETTERS } from '../../config.js';
import { COLORBLIND_COLORS } from '../../core/rewards.js';
import { el, setupButton } from '../dom.js';

/** @param {UiContext} ctx */
export function setupColorsPanel({ state, colors: colorManager, cubeRenderer, gameSettings }) {
    function populateColorsPanel() {
        const list = document.getElementById('colors-list');
        list.replaceChildren();
        colorManager.colorNames.forEach(key => {
            const hex = colorManager.intToHex(colorManager.getColor(key));
            // hex is always #rrggbb: ColorManager only loads and stores 0x000000-0xFFFFFF
            const input = el('input', { attrs: { type: 'color', value: hex, 'data-key': key } });
            input.onchange = (e) => { colorManager.setColor(key, colorManager.hexToInt(e.target.value)); };
            list.appendChild(el('div', { className: 'color-item' }, [
                el('span', { className: 'color-label', text: COLOR_LETTERS[key], attrs: { style: `color:${hex}` } }),
                input,
            ]));
        });
    }

    setupButton('settings-colors-btn', () => { state.select(null); document.getElementById('colors-overlay').classList.add('visible'); document.getElementById('colors-overlay').style.display='flex'; populateColorsPanel(); });
    document.getElementById('colors-close').onclick = () => document.getElementById('colors-overlay').classList.remove('visible');
    document.getElementById('colors-apply').onclick = () => { colorManager.save(); cubeRenderer.updateTextures(gameSettings.usingNumbers); document.getElementById('colors-overlay').classList.remove('visible'); };
    document.getElementById('colors-reset').onclick = () => { colorManager.reset(); cubeRenderer.updateTextures(gameSettings.usingNumbers); populateColorsPanel(); };
    document.getElementById('colors-colorblind').onclick = () => {
        colorManager.applyPalette(COLORBLIND_COLORS);
        cubeRenderer.updateTextures(gameSettings.usingNumbers);
        populateColorsPanel();
    };
}
