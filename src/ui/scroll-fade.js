/**
 * A fade at the bottom of a panel's list while there is more to read below it (2.14). Overlay
 * scrollbars (macOS, iPadOS) stay hidden until the list is scrolled, so a list cut off between
 * two rows looked complete: in a 1440×900 window Settings hid its How to Play button that way.
 * The list gets the class `more-below` while it can scroll further down, and the CSS
 * (styles/panels.css) masks its bottom edge; at the end the fade goes and the last row shows whole.
 */
import { SCROLL_FADE } from '../config.js';

/** Every panel's scrolling list. */
export const SCROLL_FADE_IDS = Object.freeze([
    'settings-content', 'goals-list', 'colors-list', 'effects-list', 'sounds-list', 'help-body', 'rewards-body',
]);

/**
 * Whether a scroll box has content below what it shows.
 * @param {{ scrollTop: number, clientHeight: number, scrollHeight: number }} box
 */
export function hasMoreBelow({ scrollTop, clientHeight, scrollHeight }) {
    return scrollHeight - clientHeight - scrollTop > SCROLL_FADE.slackPx;
}

/**
 * Keep each list's `more-below` class up to date: when it scrolls, when its size changes (a panel
 * opening, a window resize) and when its content changes (the Collection renders cards as it
 * scrolls; How to Play is rebuilt each time it opens).
 * @param {Document} [doc]
 */
export function connectScrollFade(doc = document) {
    for (const id of SCROLL_FADE_IDS) {
        const box = doc.getElementById(id);
        const update = () => box.classList.toggle('more-below', hasMoreBelow(box));
        box.addEventListener('scroll', update, { passive: true });
        new ResizeObserver(update).observe(box);
        new MutationObserver(update).observe(box, { childList: true, subtree: true });
        update();
    }
}
