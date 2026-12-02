/**
 * The Collection panel: every shape (undiscovered ones hidden) with its count and date,
 * in one of three sort orders, plus the lifetime stats. The panel half of the original
 * GoalsManager, moved verbatim.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 */
import { setupButton } from '../dom.js';

/**
 * @param {import('../../persistence/progress.js').Progress} progress
 * @param {'count'|'date'|'name'} [sortBy]
 */
export function renderCollection(progress, sortBy = 'count') {
    const list = document.getElementById('goals-list');
    const stats = document.getElementById('goals-stats');
    const goals = progress.getSortedGoals(sortBy);

    list.innerHTML = goals.map(g => {
        const discovered = g.count > 0;
        const dateStr = g.firstDate ? new Date(g.firstDate).toLocaleDateString() : 'Not yet';
        return `<div class="goal-item">
                <span class="goal-icon">${discovered ? g.icon : '❓'}</span>
                <div class="goal-info">
                    <div class="goal-name ${discovered ? '' : 'undiscovered'}">${discovered ? g.name : '???'}</div>
                    <div class="goal-detail">${discovered ? dateStr : 'Keep matching!'}</div>
                </div>
                <span class="goal-count ${g.count === 0 ? 'zero' : ''}">${g.count}</span>
            </div>`;
    }).join('');

    const s = progress.data.stats;
    stats.innerHTML = `
            <div class="stat-item">Lifetime Score: <span>${(s.lifetimeScore || 0).toLocaleString()}</span></div>
            <div class="stat-item">Cubes Cleared: <span>${s.totalCubesCleared.toLocaleString()}</span></div>
            <div class="stat-item">Total Matches: <span>${s.totalMatches.toLocaleString()}</span></div>
            <div class="stat-item">Best Combo: <span>${s.maxCombo}×</span></div>
            <div class="stat-item">BOXED IN: <span>${s.boxedInBonuses}</span></div>
            <div class="stat-item">Triple Threats: <span>${s.tripleThreats || 0}</span></div>
            <div class="stat-item">Smart Moves: <span>${s.smartMoves || 0}</span></div>
            <div class="stat-item">Line Clears: <span>${s.lineClears || 0}</span></div>
            <div class="stat-item">Panel Clears: <span>${s.panelClears || 0}</span></div>
        `;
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
