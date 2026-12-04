/**
 * Small DOM helpers shared by the UI modules.
 */

/**
 * Create an element. Text is set with textContent and attributes with setAttribute, so data is
 * never parsed as HTML.
 * @param {string} tag
 * @param {{ className?: string, text?: string|number, attrs?: Record<string, string> }} [props]
 * @param {Node[]} [children]
 * @returns {HTMLElement}
 */
export function el(tag, { className, text, attrs = {} } = {}, children = []) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (text !== undefined) node.textContent = String(text);
    node.append(...children);
    return node;
}

/** Overlays that, while open, stop clicks from reaching the board. */
export const BLOCKING_OVERLAYS = [
    'settings-overlay', 'goals-overlay', 'colors-overlay', 'effects-overlay', 'sounds-overlay', 'reset-confirm', 'help-overlay',
    'rewards-overlay',
];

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
