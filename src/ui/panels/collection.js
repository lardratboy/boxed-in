/**
 * The Collection panel: every shape (undiscovered ones hidden) with its count and date,
 * in one of three sort orders, plus the lifetime stats. The panel half of the original
 * GoalsManager, moved; rows are built with createElement (2.3).
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { el, setupButton } from '../dom.js';

/**
 * @param {import('../../persistence/progress.js').Progress} progress
 * @param {'count'|'date'|'name'} [sortBy]
 */
export function renderCollection(progress, sortBy = 'count') {
    const list = document.getElementById('goals-list');
    const stats = document.getElementById('goals-stats');
    const goals = progress.getSortedGoals(sortBy);

    list.replaceChildren(...goals.map(g => {
        const discovered = g.count > 0;
        const dateStr = g.firstDate ? new Date(g.firstDate).toLocaleDateString() : 'Not yet';
        return el('div', { className: 'goal-item' }, [
            el('span', { className: 'goal-icon', text: discovered ? g.icon : '❓' }),
            el('div', { className: 'goal-info' }, [
                el('div', { className: discovered ? 'goal-name' : 'goal-name undiscovered', text: discovered ? g.name : '???' }),
                el('div', { className: 'goal-detail', text: discovered ? dateStr : 'Keep matching!' }),
            ]),
            el('span', { className: g.count === 0 ? 'goal-count zero' : 'goal-count', text: g.count }),
        ]);
    }));

    const s = progress.data.stats;
    const stat = (label, value) => el('div', { className: 'stat-item' }, [`${label}: `, el('span', { text: value })]);
    stats.replaceChildren(
        stat('Lifetime Score', (s.lifetimeScore || 0).toLocaleString()),
        stat('Cubes Cleared', s.totalCubesCleared.toLocaleString()),
        stat('Total Matches', s.totalMatches.toLocaleString()),
        stat('Best Combo', `${s.maxCombo}×`),
        stat('BOXED IN', s.boxedInBonuses),
        stat('Triple Threats', s.tripleThreats || 0),
        stat('Smart Moves', s.smartMoves || 0),
        stat('Line Clears', s.lineClears || 0),
        stat('Panel Clears', s.panelClears || 0),
    );
}

/**
 * @param {UiContext} ctx
 * @returns {{ render: () => void }} re-render in the current sort order
 */
export function setupCollectionPanel({ state, sound, progress }) {
    let currentGoalSort = 'count';
    const render = () => renderCollection(progress, currentGoalSort);

    setupButton('settings-goals-btn', () => { state.select(null); render(); document.getElementById('goals-overlay').classList.add('visible'); document.getElementById('goals-overlay').style.display='flex'; });
    document.getElementById('goals-close').onclick = () => document.getElementById('goals-overlay').classList.remove('visible');

    // Goals sort buttons
    document.querySelectorAll('#goals-sort .sort-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const sortBy = btn.dataset.sort;
            if (sortBy === currentGoalSort) return;
            currentGoalSort = sortBy;
            document.querySelectorAll('#goals-sort .sort-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderCollection(progress, sortBy);
            sound.click();
        });
    });
    return { render };
}
