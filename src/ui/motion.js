/**
 * Reduced motion (2.11). Settings › Effects › Reduce Motion is Auto (follow the system's
 * prefers-reduced-motion), On or Off. While motion is reduced:
 * - cubes do not spin, there are no particles and the stars stand still;
 * - matched cubes, their flash and the selection cursor hold steady instead of pulsing;
 * - popups, the record card, the combo multiplier and toasts fade in place instead of
 *   flying, tilting or scaling (body.reduce-motion in the CSS, fadeInPlace here).
 * Cubes still slide to their places, since that shows where they go. Nothing here touches
 * the rules, the timings or the game RNG.
 *
 * The effective state is effects.motionReduced, read live by the render and UI modules.
 */

/** The Reduce Motion choices, in the order the Effects panel cycles them. */
export const REDUCE_MOTION_CHOICES = ['auto', 'on', 'off'];

/** The media query a system's reduced-motion setting answers. */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Whether motion is reduced, for a choice and the system's preference.
 * @param {string} choice  'auto' | 'on' | 'off' (anything else counts as 'auto')
 * @param {boolean} systemReduces  prefers-reduced-motion: reduce
 */
export function isMotionReduced(choice, systemReduces) {
    if (choice === 'on') return true;
    if (choice === 'off') return false;
    return systemReduces;
}

/**
 * The keyframes of a popup as a fade in place: each keeps its offset and opacity (1 where it
 * had none), every transform becomes `rest`, and any other property (top) is dropped.
 * @param {Keyframe[]} keyframes @param {string} [rest]  the transform to hold, e.g. 'translateX(-50%)'
 * @returns {Keyframe[]}
 */
export function fadeInPlace(keyframes, rest) {
    return keyframes.map(({ offset, opacity = 1 }) => ({
        offset, opacity, ...(rest === undefined ? {} : { transform: rest }),
    }));
}

/**
 * Keep effects.motionReduced and the page's reduce-motion class up to date with the choice in
 * effects.reduceMotion and the system's preference, which can change while the game runs.
 * @param {{ effects: { reduceMotion: string, motionReduced: boolean },
 *           matchMedia?: (query: string) => MediaQueryList, root?: Element }} deps
 * @returns {{ update: () => void, systemReduces: () => boolean }}
 *   update: call after the choice changes
 */
export function connectReducedMotion({ effects, matchMedia = q => window.matchMedia(q), root = document.body }) {
    const query = matchMedia(REDUCED_MOTION_QUERY);
    const update = () => {
        effects.motionReduced = isMotionReduced(effects.reduceMotion, query.matches);
        root.classList.toggle('reduce-motion', effects.motionReduced);
    };
    query.addEventListener('change', update);
    update();
    return { update, systemReduces: () => query.matches };
}
