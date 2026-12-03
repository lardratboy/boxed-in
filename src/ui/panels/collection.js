/**
 * The Collection panel: one card per shape family found (ui/collection-cards.js), all time or
 * this session, sorted by most found, newest or completion, and filtered by size; then the
 * lifetime stats and awards. Cards render a page at a time as the list scrolls, because a
 * player can collect thousands of families.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 * @typedef {{ scope: 'all'|'session', sort: 'count'|'newest'|'completion', size: string }} View
 */
import { COLLECTION } from '../../config.js';
import { completionScore, completions, familySize, isCornerFamily } from '../../core/families.js';
import { familyCard } from '../collection-cards.js';
import { el, setupButton } from '../dom.js';

/** Size filter values: 'all', a cell count, '7+' or 'corner'. @param {string} size */
function sizeFilter(size) {
    if (size === 'all') return () => true;
    if (size === 'corner') return (f) => isCornerFamily(f.sig);
    if (size.endsWith('+')) return (f) => familySize(f.sig) >= parseInt(size, 10);
    return (f) => familySize(f.sig) === parseInt(size, 10);
}

/** @type {IntersectionObserver|null} */
let pager = null;

/**
 * @param {{ progress: import('../../persistence/progress.js').Progress,
 *           families: import('../../persistence/families.js').FamilyCollection,
 *           colorOf: (key: string) => string }} deps
 * @param {View} view
 */
export function renderCollection({ progress, families, colorOf }, view) {
    const inPlay = families.colorIndexesInPlay();
    const all = families.list(view.scope);
    const score = new Map(all.map(f => [f.sig, completionScore(f.sig, f.b, inPlay)]));
    const shown = all.filter(sizeFilter(view.size));
    if (view.sort === 'count') shown.sort((a, b) => b.n - a.n || a.d - b.d);
    else if (view.sort === 'newest') shown.sort((a, b) => b.d - a.d);
    else shown.sort((a, b) => score.get(b.sig) - score.get(a.sig) || b.n - a.n || a.d - b.d);

    // Summary of the scope (not the filter).
    const done = all.map(f => completions(f.sig, f.b, inPlay));
    const tally = (k) => done.filter(c => c[k]).length;
    const fresh = view.scope === 'all' && families.newThisSession() ? ` (+${families.newThisSession()} this session)` : '';
    document.getElementById('goals-summary').textContent =
        `${all.length} ${all.length === 1 ? 'shape' : 'shapes'}${fresh} · 🌈 ${tally('rainbow')} · 🔄 ${tally('orientations')} · 🧱 ${tally('walls')}`;

    // Cards, a page at a time.
    const list = document.getElementById('goals-list');
    pager?.disconnect();
    pager = null;
    list.scrollTop = 0;
    if (!shown.length) {
        const empty = !all.length
            ? (view.scope === 'session' ? 'Nothing collected this session yet.' : 'No shapes yet. Make a match!')
            : 'No shapes of this size yet.';
        list.replaceChildren(el('div', { className: 'goals-empty', text: empty }));
    } else {
        const grid = el('div', { className: 'family-grid' });
        list.replaceChildren(grid);
        let next = 0;
        const more = () => {
            grid.append(...shown.slice(next, next + COLLECTION.pageSize).map(f => familyCard(f, { inPlay, colorOf })));
            next += COLLECTION.pageSize;
            if (next >= shown.length) { pager?.disconnect(); pager = null; sentinel.remove(); }
        };
        const sentinel = el('div', { className: 'family-more' });
        list.append(sentinel);
        more();
        if (next < shown.length && typeof IntersectionObserver === 'function') {
            pager = new IntersectionObserver((seen) => { if (seen.some(e => e.isIntersecting)) more(); }, { root: list, rootMargin: '200px' });
            pager.observe(sentinel);
        }
    }

    const s = progress.data.stats;
    const awards = progress.data.shapes;
    const stat = (label, value) => el('div', { className: 'stat-item' }, [`${label}: `, el('span', { text: value })]);
    // A record a 0.9 save never kept shows as a dash until a move sets it.
    const record = (value, text) => (value ? text(value) : '—');
    document.getElementById('goals-stats').replaceChildren(
        stat('Lifetime Score', (s.lifetimeScore || 0).toLocaleString()),
        stat('Cubes Cleared', s.totalCubesCleared.toLocaleString()),
        stat('Total Matches', s.totalMatches.toLocaleString()),
        stat('Best Combo', `${s.maxCombo}×`),
        stat('Best Move', record(s.bestMovePoints, v => `${v.toLocaleString()} pts`)),
        stat('Most Cubes in a Move', record(s.bestMoveCubes, v => v.toLocaleString())),
        stat('BOXED IN', s.boxedInBonuses),
        stat('Triple Threats', s.tripleThreats || 0),
        stat('Smart Moves', s.smartMoves || 0),
        stat('Line Clears', s.lineClears || 0),
        stat('Panel Clears', s.panelClears || 0),
        stat('Bridges', awards.bridge?.count || 0),
        stat('Trifectas', awards.trifecta?.count || 0),
    );
}

/**
 * @param {UiContext} ctx
 * @returns {{ render: () => void }} re-render the current view
 */
export function setupCollectionPanel({ state, sound, progress, families, colors }) {
    /** @type {View} */
    const view = { scope: 'all', sort: 'count', size: 'all' };
    const colorOf = (key) => colors.intToHex(colors.getColor(key));
    const render = () => renderCollection({ progress, families, colorOf }, view);
    const overlay = document.getElementById('goals-overlay');

    setupButton('settings-goals-btn', () => { state.select(null); render(); overlay.classList.add('visible'); overlay.style.display = 'flex'; });
    document.getElementById('goals-close').onclick = () => overlay.classList.remove('visible');

    /** Buttons that pick one value of the view (scope or sort). */
    const choose = (selector, attr, key) => {
        const buttons = document.querySelectorAll(selector);
        buttons.forEach(btn => btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const value = btn.dataset[attr];
            if (value === view[key]) return;
            view[key] = value;
            buttons.forEach(b => b.classList.toggle('active', b === btn));
            render();
            sound.click();
        }));
    };
    choose('#goals-scope .sort-btn', 'scope', 'scope');
    choose('#goals-sort .sort-btn', 'sort', 'sort');
    const size = /** @type {HTMLSelectElement} */ (document.getElementById('goals-size'));
    size.addEventListener('click', (e) => e.stopPropagation());
    size.addEventListener('change', () => { view.size = size.value; render(); sound.click(); });
    return { render };
}
