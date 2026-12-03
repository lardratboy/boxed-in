/**
 * The level on the HUD (2.8): "LEVEL n" and a bar filling toward the next level, under the
 * score. It shows the saved lifetime score's progress, so it moves when a move's points are
 * banked (chain end), not while the score counts up, and replay's historical scores leave it alone.
 * A level-up makes it glow, and its toast names what the level unlocks.
 */
import { levelProgress } from '../core/levels.js';
import { REWARD_KINDS, REWARDS, rewardsUnlocked } from '../core/rewards.js';

const LEVEL_UP_GLOW_MS = 2000;

/** A reward as a toast or panel names it, e.g. "Neon palette". @param {import('../core/rewards.js').Reward} r */
export const rewardName = (r) => `${r.name} ${REWARD_KINDS[r.kind].unit}`;

/**
 * What a level-up toast says.
 * @param {{ from: number, to: number }} rise
 * @returns {{ icon: string, title: string, text: string }}
 */
export function levelUpToast({ from, to }) {
    const unlocked = rewardsUnlocked(from, to);
    const next = REWARDS.find(r => r.level > to);
    const text = unlocked.length ? ` Unlocked: ${unlocked.map(rewardName).join(', ')}`
        : next ? ` Next reward at level ${next.level}` : ' Keep going!';
    return { icon: '⭐', title: `Level ${to}!`, text };
}

export class LevelDisplay {
    /** @param {{ progress: import('../persistence/progress.js').Progress }} deps */
    constructor({ progress }) {
        this.progress = progress;
        this.root = document.getElementById('level-display');
        this.label = document.getElementById('level-label');
        this.fill = document.getElementById('level-fill');
        this.glowTimer = null;
    }

    /** Show the saved level and progress. */
    render() {
        const { lifetimeScore = 0, level = 1 } = this.progress.data.stats;
        const p = levelProgress(lifetimeScore, level);
        this.label.textContent = `LEVEL ${p.level}`;
        this.fill.style.width = `${(p.fraction * 100).toFixed(1)}%`;
        this.root.title = `${(lifetimeScore - p.from).toLocaleString()} / ${(p.to - p.from).toLocaleString()} points to level ${p.level + 1}`;
    }

    /** A new level: show it, glowing for a moment. */
    levelUp() {
        this.render();
        this.root.classList.add('level-up');
        clearTimeout(this.glowTimer);
        this.glowTimer = setTimeout(() => this.root.classList.remove('level-up'), LEVEL_UP_GLOW_MS);
    }
}
