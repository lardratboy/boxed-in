/**
 * The how-to-play screen (2.6). It opens by itself until the player has closed it once (setting
 * `howToPlaySeen`), and from the menu's How to Play button after that. Its text is rebuilt each
 * time it opens, from the rules in play (ui/how-to-play.js).
 *
 * It stays out of the way of play: it closes with its buttons, a click or tap outside the panel,
 * or Escape, and that click never reaches the board (it would select a cube under it).
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { GRID_SIZE } from '../../config.js';
import { el, setupButton, showOverlay, hideOverlay } from '../dom.js';
import { howToPlaySections } from '../how-to-play.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Diagram geometry: cell size in px, and the margin around the drawing. */
const CELL = 16, MARGIN = 10;
const COS30 = Math.cos(Math.PI / 6);

/** @param {string} tag @param {Record<string, string|number>} attrs @param {Element[]} [children] */
function svg(tag, attrs, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    node.append(...children);
    return node;
}

/**
 * The corner as the camera sees it: left wall (x = 0), right wall (z = 0) and floor (y = 0),
 * with x running right-down, z left-down and y up. Grid coordinates are in cells.
 * @param {number} x @param {number} y @param {number} z @returns {[number, number]}
 */
function project(x, y, z) {
    const ox = MARGIN + GRID_SIZE * CELL * COS30, oy = MARGIN + GRID_SIZE * CELL;
    return [ox + (x - z) * CELL * COS30, oy + (x + z) * CELL / 2 - y * CELL];
}

/** The four corners of a cell: on `face`, at (a, b) in the face's own two axes. */
function cellCorners(face, a, b) {
    const at = {
        left: (u, v) => project(0, u, v),   // a = y, b = z
        right: (u, v) => project(v, u, 0),  // a = y, b = x
        floor: (u, v) => project(u, 0, v),  // a = x, b = z
    }[face];
    return [at(a, b), at(a + 1, b), at(a + 1, b + 1), at(a, b + 1)];
}

const pointsOf = (corners) => corners.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** A pair of neighbors across each of the three edges: [face, a, b] cells (see cellCorners). */
const EDGE_PAIRS = [
    { cells: [['left', 3, 0], ['right', 3, 0]], color: '#ff66cc' },  // left wall / right wall
    { cells: [['left', 0, 2], ['floor', 0, 2]], color: '#00d4ff' },  // left wall / floor
    { cells: [['right', 0, 2], ['floor', 2, 0]], color: '#ffd84d' }, // right wall / floor
];

/** A small drawing of the three walls, with a pair of neighbors across each edge where two meet. */
export function cornerDiagram() {
    const width = 2 * (MARGIN + GRID_SIZE * CELL * COS30);
    const height = 2 * (MARGIN + GRID_SIZE * CELL);
    const cells = [];
    for (const face of ['left', 'right', 'floor']) {
        for (let a = 0; a < GRID_SIZE; a++) {
            for (let b = 0; b < GRID_SIZE; b++) {
                cells.push(svg('polygon', { points: pointsOf(cellCorners(face, a, b)), class: `help-cell help-${face}` }));
            }
        }
    }
    const pairs = EDGE_PAIRS.flatMap(({ cells: pair, color }) => pair.map(([face, a, b]) =>
        svg('polygon', { points: pointsOf(cellCorners(face, a, b)), fill: color, class: 'help-pick' })));
    return svg('svg', {
        viewBox: `0 0 ${width.toFixed(0)} ${height.toFixed(0)}`, width: width.toFixed(0), height: height.toFixed(0),
        role: 'img', 'aria-label': 'The three walls meeting at a corner, with a pair of neighboring cubes across each edge',
        class: 'help-diagram',
    }, [...cells, ...pairs]);
}

/** @param {import('../how-to-play.js').Section} section */
function renderSection(section) {
    const children = [el('h3', { text: section.title }), ...section.lines.map((text) => el('p', { text }))];
    if (section.diagram) {
        children.push(el('figure', { className: 'help-figure' }, [
            cornerDiagram(),
            el('figcaption', { text: 'Each colored pair are neighbors across an edge.' }),
        ]));
    }
    if (section.bonuses) {
        children.push(el('ul', { className: 'help-bonuses' }, section.bonuses.map((b) => el('li', {}, [
            el('span', { className: 'help-bonus-name', text: b.name }),
            el('span', { className: 'help-bonus-points', text: b.points }),
            el('span', { className: 'help-bonus-text', text: b.text }),
        ]))));
    }
    return el('section', { className: 'help-section', attrs: { 'data-section': section.id } }, children);
}

/**
 * @param {UiContext} ctx
 * @returns {{ open: () => void, close: () => void, isOpen: () => boolean }}
 */
export function setupHowToPlay({ state, sound, settings, gameSettings }) {
    const overlay = document.getElementById('help-overlay');
    const body = document.getElementById('help-body');
    const isOpen = () => overlay.classList.contains('visible');

    const open = () => {
        state.select(null);
        body.replaceChildren(...howToPlaySections(gameSettings).map(renderSection));
        body.scrollTop = 0;
        showOverlay('help-overlay');
    };
    const close = () => {
        if (!isOpen()) return;
        hideOverlay('help-overlay');
        sound.resume(); // a tap or key here is a user gesture: let sound start
        if (!settings.get('howToPlaySeen')) settings.set('howToPlaySeen', true);
    };

    setupButton('settings-help-btn', open);
    setupButton('help-close', close);
    setupButton('help-play', close);
    overlay.addEventListener('click', (e) => {
        if (e.target !== overlay) return;
        e.stopPropagation(); // the board listens for clicks on the window
        close();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });

    if (!settings.get('howToPlaySeen')) open();
    return { open, close, isOpen };
}
