/**
 * The Settings panel (menu button): symbols, swap mode, match size, color count, spinning
 * cubes and sound, plus the buttons that open the other panels and replay, and (since 2.3)
 * export and import a replay. The original handlers and initializeUIFromSettings, moved
 * (button rendering shared).
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { setupButton } from '../dom.js';

function renderSymbols(usingNumbers) {
    document.getElementById('toggle-symbols').textContent = usingNumbers ? 'Numbers' : 'Letters';
}

function renderSwapMode(swapMode) {
    const btn = document.getElementById('toggle-swap-mode');
    btn.className = 'settings-button';
    if (swapMode === 'free') { btn.textContent = 'Free'; btn.classList.add('free-mode'); }
    else if (swapMode === 'moore') { btn.textContent = '8-Neighbor'; btn.classList.add('moore-mode'); }
    else { btn.textContent = '4-Neighbor'; }
}

function renderMatchMode(minMatchSize) {
    const btn = document.getElementById('toggle-match-mode');
    btn.textContent = `Match ${minMatchSize}+`;
    btn.classList.remove('match-4', 'match-5');
    if (minMatchSize === 4) btn.classList.add('match-4');
    if (minMatchSize === 5) btn.classList.add('match-5');
}

function renderColorCount(colorCount) {
    document.getElementById('toggle-colors').textContent = `${colorCount} Colors`;
}

// Flair button (controls spinning cubes from main settings)
function renderFlair(spinningCubes) {
    const btn = document.getElementById('toggle-flair');
    btn.textContent = spinningCubes ? '✨ On' : 'Off';
    btn.classList.toggle('disabled', !spinningCubes);
}

// Export needs at least one move (the live log, or the replay shown)
function renderReplayFiles(canExport) {
    document.getElementById('settings-replay-export').disabled = !canExport;
}

function renderSound(enabled) {
    const btn = document.getElementById('toggle-sound');
    btn.textContent = enabled ? '🔊 On' : '🔇 Off';
    btn.classList.toggle('muted', !enabled);
}

/**
 * @param {UiContext} ctx
 * @returns {{ toggleSettings: () => void }}
 */
export function setupSettingsPanel(ctx) {
    const { state, sound, settings, effects, gameSettings, cubeRenderer } = ctx;

    const toggleSettings = () => {
        const el = document.getElementById('settings-overlay');
        if (el.classList.contains('visible')) { el.classList.remove('visible'); setTimeout(() => el.style.display='none',300); document.getElementById('menu-button').classList.remove('open'); }
        else { renderReplayFiles(ctx.canExportReplay()); el.style.display='flex'; el.offsetHeight; el.classList.add('visible'); document.getElementById('menu-button').classList.add('open'); state.select(null); }
        sound.click();
    };
    setupButton('menu-button', toggleSettings);
    document.getElementById('settings-overlay').onclick = e => { if (e.target.id === 'settings-overlay') toggleSettings(); };

    setupButton('toggle-symbols', () => {
        gameSettings.usingNumbers = !gameSettings.usingNumbers;
        settings.set('usingNumbers', gameSettings.usingNumbers);
        renderSymbols(gameSettings.usingNumbers);
        cubeRenderer.updateTextures(gameSettings.usingNumbers);
        sound.click();
    });

    setupButton('toggle-swap-mode', () => {
        const { swapMode } = gameSettings;
        gameSettings.swapMode = swapMode === 'neumann' ? 'moore' : swapMode === 'moore' ? 'free' : 'neumann';
        settings.set('swapMode', gameSettings.swapMode);
        renderSwapMode(gameSettings.swapMode);
        sound.click();
    });

    setupButton('toggle-match-mode', () => {
        const { minMatchSize } = gameSettings;
        gameSettings.minMatchSize = minMatchSize === 3 ? 4 : minMatchSize === 4 ? 5 : 3;
        settings.set('minMatchSize', gameSettings.minMatchSize);
        renderMatchMode(gameSettings.minMatchSize);
        sound.click();
    });

    setupButton('toggle-colors', () => {
        const { colorCount } = gameSettings;
        gameSettings.colorCount = colorCount === 5 ? 6 : colorCount === 6 ? 7 : colorCount === 7 ? 8 : 5;
        settings.set('colorCount', gameSettings.colorCount);
        gameSettings.activeColorKeys = ctx.allColorKeys.slice(0, gameSettings.colorCount);
        renderColorCount(gameSettings.colorCount);
        cubeRenderer.updateTextures(gameSettings.usingNumbers);
        ctx.resetBoard(); // Reset board on color change
        sound.click();
    });

    setupButton('toggle-flair', () => {
        effects.spinningCubes = !effects.spinningCubes;
        settings.set('flairSpinningCubes', effects.spinningCubes);
        renderFlair(effects.spinningCubes);
        sound.click();
    });

    setupButton('toggle-sound', () => {
        const enabled = !sound.isEnabled();
        sound.setEnabled(enabled);
        settings.set('soundEnabled', enabled);
        renderSound(enabled);
        if (enabled) sound.click();
    });

    setupButton('settings-replay-btn', () => { state.select(null); toggleSettings(); ctx.enterReplayMode(); });
    setupButton('settings-replay-export', () => { ctx.exportReplay(); sound.click(); });
    setupButton('settings-replay-import', () => { toggleSettings(); ctx.importReplay(); });

    // INITIALIZE UI FROM SAVED SETTINGS
    renderSymbols(gameSettings.usingNumbers);
    renderSwapMode(gameSettings.swapMode);
    renderMatchMode(gameSettings.minMatchSize);
    renderColorCount(gameSettings.colorCount);
    renderFlair(effects.spinningCubes);
    renderSound(sound.isEnabled());
    renderReplayFiles(ctx.canExportReplay());

    return { toggleSettings };
}
