/**
 * The Level & Rewards panel (2.8): the level, its progress, and every cosmetic reward by kind
 * (core/rewards.js), with the level each unlocks at. Choosing an unlocked one applies it at once:
 * a palette sets the eight cube colors (the Colors panel can still edit them), a cube style or a
 * starfield is saved as a setting. A locked reward shows its level and cannot be chosen.
 *
 * Like the how-to-play screen, it closes with ✕, Escape or a click outside the panel, and that
 * click never reaches the board.
 *
 * @typedef {import('./context.js').UiContext} UiContext
 * @typedef {import('../../core/rewards.js').Reward} Reward
 */
import { COLOR_KEYS } from '../../config.js';
import { levelProgress } from '../../core/levels.js';
import { REWARD_KINDS, activeReward, isUnlocked, rewardsOf } from '../../core/rewards.js';
import { el, setupButton, showOverlay, hideOverlay } from '../dom.js';

/** Settings key of the choice of each kind saved as a setting (palettes are saved as the colors). */
export const STYLE_SETTINGS = { cubes: 'cubeStyle', stars: 'starfieldStyle' };

const hex = (n) => '#' + n.toString(16).padStart(6, '0');

/** A small picture of a reward. @param {Reward} r */
function preview(r) {
    if (r.kind === 'palette') {
        return el('span', { className: 'reward-swatches' }, COLOR_KEYS.map(k =>
            el('span', { className: 'reward-swatch', attrs: { style: `background:${hex(r.colors[k])}` } })));
    }
    if (r.kind === 'stars') {
        return el('span', { className: 'reward-stars' }, r.stars.map(c =>
            el('span', { className: 'reward-star', attrs: { style: `background:${hex(c)};box-shadow:0 0 6px ${hex(c)}` } })));
    }
    return el('span', { className: `reward-cube reward-cube-${r.id}` });
}

/**
 * @param {UiContext} ctx
 * @returns {{ open: () => void, close: () => void, render: () => void }}
 */
export function setupRewardsPanel({ state, sound, settings, colors, progress, applyLook }) {
    const overlay = document.getElementById('rewards-overlay');
    const body = document.getElementById('rewards-body');
    const isOpen = () => overlay.classList.contains('visible');
    const level = () => progress.data.stats.level || 1;

    /** Whether `r` is the one in use. @param {Reward} r */
    const inUse = (r) => (r.kind === 'palette'
        ? colors.matches(r.colors)
        : activeReward(r.kind, settings.get(STYLE_SETTINGS[r.kind]), level()).id === r.id);

    /** @param {Reward} r */
    const choose = (r) => {
        if (!isUnlocked(r, level())) return;
        if (r.kind === 'palette') colors.applyPalette(r.colors);
        else settings.set(STYLE_SETTINGS[r.kind], r.id);
        applyLook();
        render();
        sound.click();
    };

    /** @param {Reward} r */
    const choice = (r) => {
        const open = isUnlocked(r, level());
        const btn = el('button', {
            className: `reward-choice${inUse(r) ? ' active' : ''}${open ? '' : ' locked'}`,
            attrs: { 'data-kind': r.kind, 'data-id': r.id, ...(open ? {} : { disabled: '' }), 'aria-pressed': String(inUse(r)) },
        }, [preview(r), el('span', { className: 'reward-name', text: r.name }),
            ...(open ? [] : [el('span', { className: 'reward-lock', text: `🔒 Level ${r.level}` })])]);
        btn.addEventListener('click', (e) => { e.stopPropagation(); choose(r); });
        return btn;
    };

    function render() {
        const { lifetimeScore = 0 } = progress.data.stats;
        const p = levelProgress(lifetimeScore, level());
        document.getElementById('rewards-level').replaceChildren(
            el('div', { className: 'rewards-level-title', text: `Level ${p.level}` }),
            el('div', { className: 'rewards-bar' }, [el('div', { className: 'rewards-bar-fill', attrs: { style: `width:${(p.fraction * 100).toFixed(1)}%` } })]),
            el('div', { className: 'rewards-level-next', text: `${Math.max(0, lifetimeScore - p.from).toLocaleString()} / ${(p.to - p.from).toLocaleString()} points to level ${p.level + 1}` }),
        );
        body.replaceChildren(...Object.entries(REWARD_KINDS).map(([kind, { title }]) =>
            el('section', { className: 'rewards-group', attrs: { 'data-kind': kind } }, [
                el('h3', { text: title }),
                el('div', { className: 'rewards-choices' }, rewardsOf(/** @type {any} */ (kind)).map(choice)),
            ])));
    }

    const open = () => { state.select(null); render(); body.scrollTop = 0; showOverlay('rewards-overlay'); };
    const close = () => { if (isOpen()) hideOverlay('rewards-overlay'); };

    setupButton('settings-rewards-btn', open);
    setupButton('rewards-close', close);
    overlay.addEventListener('click', (e) => {
        if (e.target !== overlay) return;
        e.stopPropagation(); // the board listens for clicks on the window
        close();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
    return { open, close, render };
}
