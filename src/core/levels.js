/**
 * Levels (2.8): the lifetime score sets a level, with no cap (play is endless). Pure.
 * Thresholds come from LEVELS in config.js.
 */
import { LEVELS } from '../config.js';

/** Points the lifetime score needs to reach `level` (level 1 needs none). @param {number} level */
export function levelThreshold(level) {
    return LEVELS.pointsPerStep * (level - 1) * level / 2;
}

/** The level a lifetime score has earned. @param {number} score */
export function levelFor(score) {
    if (!(score > 0)) return 1;
    // Solve threshold(L) <= score for the largest L, then correct any rounding.
    let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + 8 * score / LEVELS.pointsPerStep)) / 2));
    while (levelThreshold(level + 1) <= score) level++;
    while (level > 1 && levelThreshold(level) > score) level--;
    return level;
}

/**
 * Progress toward the next level, for the HUD's bar. `level` is the level held, which can be
 * above the score's own (levels never go down), and then the bar is empty until the score catches up.
 * @param {number} score @param {number} level
 * @returns {{ level: number, from: number, to: number, fraction: number }}
 *   from and to: the thresholds of `level` and the next one
 */
export function levelProgress(score, level) {
    const from = levelThreshold(level), to = levelThreshold(level + 1);
    const fraction = Math.min(1, Math.max(0, (score - from) / (to - from)));
    return { level, from, to, fraction };
}
