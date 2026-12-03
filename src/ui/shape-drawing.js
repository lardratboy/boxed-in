/**
 * Small SVG drawings of shape families, for the Collection cards and the toast. A flat
 * family is drawn in its canonical form; a corner family is drawn in 3D, from the same
 * direction as the game's camera (along x = y = z), on faint outlines of the three walls.
 */
import { isCornerFamily } from '../core/families.js';
import { parseSig } from '../core/polyomino.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** @param {string} tag @param {Record<string, string|number>} attrs @param {Element[]} [children] */
function svgEl(tag, attrs, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    node.append(...children);
    return node;
}

const round = (v) => Math.round(v * 100) / 100;

/**
 * @param {string} sig  a family signature (core/families.js)
 * @param {{ size?: number, color?: string }} [opts]  size in CSS px
 * @returns {SVGSVGElement}
 */
export function drawFamily(sig, { size = 40, color = '#bb99ff' } = {}) {
    const svg = isCornerFamily(sig) ? drawCorner(sig, color) : drawFlat(sig, color);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('class', 'family-shape');
    svg.setAttribute('aria-hidden', 'true');
    return /** @type {SVGSVGElement} */ (svg);
}

/** @param {string} sig @param {string} color */
function drawFlat(sig, color) {
    const cells = parseSig(sig);
    const rows = Math.max(...cells.map(c => c[0])) + 1, cols = Math.max(...cells.map(c => c[1])) + 1;
    const span = Math.max(rows, cols, 3);
    const dx = (span - cols) / 2, dy = (span - rows) / 2;
    return svgEl('svg', { viewBox: `0 0 ${span * 10} ${span * 10}` }, cells.map(([r, c]) => svgEl('rect', {
        x: round((c + dx) * 10 + 0.6), y: round((r + dy) * 10 + 0.6), width: 8.8, height: 8.8, rx: 1.8, fill: color,
    })));
}

// Screen axes of the game camera, which looks at the corner along (-1, -1, -1).
const project = ([x, y, z]) => [(x - z) / Math.SQRT2, -(2 * y - x - z) / Math.sqrt(6)];

/** The unit square a corner-family cell covers on its wall (the corner at the origin). @param {number[]} cell */
function square([gx, gy, gz]) {
    if (gx === -1) return [[0, gy, gz], [0, gy + 1, gz], [0, gy + 1, gz + 1], [0, gy, gz + 1]];     // left wall
    if (gz === -1) return [[gx, gy, 0], [gx + 1, gy, 0], [gx + 1, gy + 1, 0], [gx, gy + 1, 0]];     // right wall
    return [[gx, 0, gz], [gx + 1, 0, gz], [gx + 1, 0, gz + 1], [gx, 0, gz + 1]];                    // floor
}
const SHADE = { left: 1, right: 0.8, floor: 0.6 };

/** @param {string} sig @param {string} color */
function drawCorner(sig, color) {
    const cells = sig.slice(2).split('|').map(s => s.split(',').map(Number));
    const reach = Math.max(1, ...cells.flat()) + 1;
    const walls = [
        [[0, 0, 0], [0, reach, 0], [0, reach, reach], [0, 0, reach]],
        [[0, 0, 0], [reach, 0, 0], [reach, reach, 0], [0, reach, 0]],
        [[0, 0, 0], [reach, 0, 0], [reach, 0, reach], [0, 0, reach]],
    ];
    const all = walls.flat().map(project);
    const minX = Math.min(...all.map(p => p[0])), minY = Math.min(...all.map(p => p[1]));
    const w = Math.max(...all.map(p => p[0])) - minX, h = Math.max(...all.map(p => p[1])) - minY;
    const side = Math.max(w, h) + 0.4;
    const ox = (side - w) / 2 - minX, oy = (side - h) / 2 - minY;
    const points = (quad) => quad.map(project).map(([x, y]) => `${round((x + ox) * 10)},${round((y + oy) * 10)}`).join(' ');
    const wallOf = ([gx, , gz]) => (gx === -1 ? 'left' : gz === -1 ? 'right' : 'floor');
    return svgEl('svg', { viewBox: `0 0 ${round(side * 10)} ${round(side * 10)}` }, [
        ...walls.map(q => svgEl('polygon', { points: points(q), fill: 'rgba(255,255,255,0.04)', stroke: 'rgba(255,255,255,0.15)', 'stroke-width': 0.5 })),
        ...cells.map(c => svgEl('polygon', {
            points: points(square(c)), fill: color, 'fill-opacity': SHADE[wallOf(c)], stroke: '#080812', 'stroke-width': 0.8,
        })),
    ]);
}
