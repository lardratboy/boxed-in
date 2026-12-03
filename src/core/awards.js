/**
 * Awards: the three entries of the 0.9 Collection that are about where a match happened,
 * not its shape. Each is counted, and its first time gets a toast. Every match's shape is
 * collected by its family instead (core/families.js). Pure.
 *
 * @typedef {import('./adjacency.js').GridCell} GridCell
 */

/**
 * Keys are stored in the player's saved progress (localStorage 'boxedIn_goals', under
 * `shapes`), so never rename them. That object also keeps the 0.9 named shapes of older
 * saves, which are no longer counted (see SHAPES_0_9_FAMILIES in core/families.js).
 */
export const AWARDS = {
    'bridge':      { name: 'Bridge',      icon: '🌉', description: 'Match spans 2 walls' },
    'trifecta':    { name: 'Trifecta',    icon: '👑', description: 'Match spans all 3 walls' },
    'panel-clear': { name: 'Panel Clear', icon: '💎', description: 'Entire 5×5 wall cleared' },
};

/**
 * The award a matched group earns by spanning walls: 'trifecta' for all three, 'bridge'
 * for two, else null. (A panel clear is a bonus of the round, not of one group.)
 * @param {GridCell[]} cubes @returns {'bridge'|'trifecta'|null}
 */
export function spanAward(cubes) {
    const planes = new Set(cubes.map(c => c.plane)).size;
    return planes === 3 ? 'trifecta' : planes === 2 ? 'bridge' : null;
}
