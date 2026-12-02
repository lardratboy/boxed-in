/**
 * Small DOM helpers shared by the UI modules.
 */

/** Overlays that, while open, stop clicks from reaching the board. */
const BLOCKING_OVERLAYS = ['settings-overlay', 'goals-overlay', 'colors-overlay', 'effects-overlay', 'sounds-overlay', 'reset-confirm'];

/** Whether any panel or dialog is open. */
export function isOverlayOpen() {
    return BLOCKING_OVERLAYS.some(id => document.getElementById(id).classList.contains('visible'));
}

/**
 * Run `handler` on click and on touchend (without the click a touch would also make),
 * without letting the event reach the board's click handler. Missing ids are ignored.
 * @param {string} id @param {(e: Event) => void} handler
 */
export function setupButton(id, handler) {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('click', e => { e.stopPropagation(); handler(e); });
    btn.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); handler(e); });
}

/** Show an overlay with its fade-in transition (display first, then the class). @param {string} id */
export function showOverlay(id) {
    const el = document.getElementById(id);
    el.style.display = 'flex';
    el.offsetHeight; // force layout so the transition runs
    el.classList.add('visible');
}

/** @param {string} id */
export function hideOverlay(id) {
    document.getElementById(id).classList.remove('visible');
}
