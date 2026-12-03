/**
 * The Reset Progress dialog (in the Collection panel): wipes stats, awards, shape families
 * and the lifetime score after a confirmation. The original handlers, plus the families and
 * (2.8) the level: the rewards it locks again go back to Classic. The cube colors stay, palette
 * or not: they are the Colors panel's, which has its own reset.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */

/**
 * @param {UiContext} ctx
 * @param {{ render: () => void }} collection  re-rendered after a reset
 */
export function setupResetDialog({ state, sound, progress, families, hud, levelDisplay, applyLook }, collection) {
    document.getElementById('reset-btn').onclick = () => {
        document.getElementById('reset-confirm').classList.add('visible');
    };
    document.getElementById('reset-cancel').onclick = () => {
        document.getElementById('reset-confirm').classList.remove('visible');
    };
    document.getElementById('reset-confirm-btn').onclick = () => {
        progress.reset();
        families.reset();
        state.score = 0; hud.setScore(0);
        levelDisplay.render();
        applyLook();
        collection.render();
        document.getElementById('reset-confirm').classList.remove('visible');
        sound.click();
    };
}
