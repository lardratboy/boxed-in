/**
 * One Collection card per shape family: the shape drawn, its name, color pips, orientation
 * pips, the walls it was found on, its count, and badges for its completions. Built with
 * el() (data never goes through innerHTML).
 */
import { COLOR_KEYS } from '../config.js';
import {
    CORNER_ORIENTATION_COUNT, PLACE_BIT, colorMask, completions, familyName, isCornerFamily, orientationMask, placeMask,
} from '../core/families.js';
import { ORIENTATION_COUNT } from '../core/polyomino.js';
import { el } from './dom.js';
import { drawFamily } from './shape-drawing.js';
import { COMPLETION_TOASTS } from './toast.js';

const WALL_LABELS = [['left', 'L', 'Left wall'], ['right', 'R', 'Right wall'], ['floor', 'F', 'Floor'], ['folded', '⤴', 'Folded over an edge']];

/**
 * @param {{ sig: string, n: number, b: number }} family
 * @param {{ inPlay: number[], colorOf: (key: string) => string }} ctx
 *   inPlay: indexes in COLOR_KEYS of the colors in play; colorOf: a color key's CSS color
 * @returns {HTMLElement}
 */
export function familyCard({ sig, n, b }, { inPlay, colorOf }) {
    const corner = isCornerFamily(sig);
    const name = familyName(sig);
    const done = completions(sig, b, inPlay);

    const colors = colorMask(b);
    const colorPips = inPlay.map(i => {
        const found = (colors >> i) & 1;
        const pip = el('span', { className: found ? 'pip found' : 'pip' });
        if (found) pip.style.backgroundColor = colorOf(COLOR_KEYS[i]);
        return pip;
    });

    const orients = orientationMask(b);
    const count = corner ? CORNER_ORIENTATION_COUNT : ORIENTATION_COUNT;
    const orientPips = [];
    for (let i = 0; i < count; i++) {
        if (i === count / 2) orientPips.push(el('span', { className: 'pip-gap' }));
        orientPips.push(el('span', { className: (orients >> i) & 1 ? 'pip orient found' : 'pip orient' }));
    }

    const places = placeMask(b);
    const walls = corner
        ? [el('span', { className: 'wall found', text: 'corner', attrs: { title: 'Wraps the corner' } })]
        : WALL_LABELS.map(([place, label, title]) => el('span', {
            className: (places >> PLACE_BIT[place]) & 1 ? 'wall found' : 'wall', text: label, attrs: { title },
        }));

    const badges = Object.keys(done).filter(k => done[k]).map(k => COMPLETION_TOASTS[k].icon).join('');

    return el('div', { className: corner ? 'family-card corner' : 'family-card', attrs: { title: name } }, [
        el('div', { className: 'family-top' }, [
            drawFamily(sig, { size: 44 }),
            el('span', { className: 'family-count', text: `×${n.toLocaleString()}` }),
        ]),
        el('div', { className: 'family-name', text: name }),
        el('div', { className: 'family-pips' }, colorPips),
        el('div', { className: 'family-pips' }, orientPips),
        el('div', { className: 'family-walls' }, walls),
        el('div', { className: 'family-badges', text: badges }),
    ]);
}
