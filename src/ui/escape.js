/**
 * Escape closes the panel on top (2.14), whichever it is: 0.9's panels (Settings, Collection,
 * Colors, Effects, Sounds), the reset dialog and the newer ones alike. One press closes one panel,
 * the way its ✕ does (Escape clicks that button), so a panel opened from Settings goes back to
 * Settings and the reset dialog back to the Collection. With no panel open, Escape leaves replay
 * (ui/keyboard.js).
 */

/**
 * Each panel's overlay and the button that closes it, top first, as the page stacks them
 * (src/styles): the reset dialog (z-index 200) over the Collection; the panels at 100, where one
 * later in the page is drawn over one before it; Settings (15) under them all. Its menu button
 * is its ✕ while it is open. tests/unit/escape.test.js checks this order against the CSS and
 * the page, and that it names every overlay that blocks the board (ui/dom.js).
 * @type {ReadonlyArray<readonly [overlay: string, closer: string]>}
 */
export const ESCAPE_ORDER = Object.freeze([
    ['reset-confirm', 'reset-cancel'],
    ['rewards-overlay', 'rewards-close'],
    ['help-overlay', 'help-close'],
    ['sounds-overlay', 'sounds-close'],
    ['effects-overlay', 'effects-close'],
    ['colors-overlay', 'colors-close'],
    ['goals-overlay', 'goals-close'],
    ['settings-overlay', 'menu-button'],
]);

/**
 * The id of the button that closes the topmost open panel, or null if none is open.
 * @param {(overlay: string) => boolean} isOpen
 * @returns {string|null}
 */
export function closerOnTop(isOpen) {
    const top = ESCAPE_ORDER.find(([overlay]) => isOpen(overlay));
    return top ? top[1] : null;
}

/**
 * Close the panel on top, if one is open.
 * @param {Document} [doc]
 * @returns {boolean} whether a panel was open (and so Escape was used up)
 */
export function closeTopPanel(doc = document) {
    const closer = closerOnTop((overlay) => doc.getElementById(overlay).classList.contains('visible'));
    if (!closer) return false;
    doc.getElementById(closer).click();
    return true;
}
