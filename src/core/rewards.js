/**
 * The cosmetic rewards that levels unlock (2.8), as data. Pure: the Colors, cube renderer and
 * starfield read the values, and the Level & Rewards panel lists them. Rewards never change the
 * rules: they only recolor the cubes and the stars, or change how the cubes are lit.
 *
 * Three kinds, each with a Classic choice open from level 1 that looks exactly like 0.9:
 * - palette: the eight cube colors (applied to the Colors panel's colors, which the player can
 *   still edit). In every palette, no two colors are closer than Classic's closest pair (yellow
 *   and orange) gives or takes a little (tests/unit/levels.test.js); the symbols on the cubes stay
 *   for anyone who cannot tell them apart. The Colorblind-safe palette (2.11) is open from level 1
 *   too: an accessibility choice, not a reward (the Colors panel offers it as well).
 * - cubes: the cube material (render/cube-renderer.js CUBE_MATERIALS).
 * - stars: the tints of the starfield's three layers, far to near (render/starfield.js).
 *
 * @typedef {'palette'|'cubes'|'stars'} RewardKind
 * @typedef {{ id: string, kind: RewardKind, name: string, level: number,
 *             colors?: Record<string, number>, stars?: number[] }} Reward
 *   id is saved (settings cubeStyle and starfieldStyle): never rename one
 */

/** What each kind is called in the panel and in level-up toasts. */
export const REWARD_KINDS = {
    palette: { title: 'Color Palette', unit: 'palette' },
    cubes: { title: 'Cube Style', unit: 'cubes' },
    stars: { title: 'Starfield', unit: 'starfield' },
};

/** The default look: 0.9's colors (persistence/colors.js DEFAULT_COLOR_MAP) and stars. */
export const CLASSIC_COLORS = {
    red: 0xff0000, green: 0x33cc00, blue: 0x0000ff, yellow: 0xfffd00,
    magenta: 0xac00dc, cyan: 0x00ddff, gray: 0xaaaaaa, orange: 0xeaaa04,
};
export const CLASSIC_STARS = [0xffffff, 0x88ccff, 0xffddaa];

/**
 * Colors told apart with any common color blindness (2.11): each within a small step (CIELAB
 * ΔE 12) of its Okabe–Ito color, with gray kept neutral, tuned so that under simulated
 * protanopia, deuteranopia and tritanopia no two are closer than ΔE 22 (Classic's red and green
 * are ΔE 11 apart under deuteranopia; tests/unit/accessibility.test.js).
 */
export const COLORBLIND_COLORS = {
    red: 0xb74700, green: 0x23a666, blue: 0x3f6ab2, yellow: 0xfadc21,
    magenta: 0xc55e90, cyan: 0x6ed2ff, gray: 0xeeeeee, orange: 0xcc9c00,
};

/** @type {Reward[]} in the order they unlock */
export const REWARDS = [
    { id: 'classic', kind: 'palette', name: 'Classic', level: 1, colors: CLASSIC_COLORS },
    { id: 'colorblind', kind: 'palette', name: 'Colorblind-safe', level: 1, colors: COLORBLIND_COLORS },
    { id: 'classic', kind: 'cubes', name: 'Classic', level: 1 },
    { id: 'classic', kind: 'stars', name: 'Classic', level: 1, stars: CLASSIC_STARS },
    { id: 'nebula', kind: 'stars', name: 'Nebula', level: 2, stars: [0xffd6ff, 0xcc88ff, 0xff88cc] },
    {
        id: 'neon', kind: 'palette', name: 'Neon', level: 3, colors: {
            red: 0xff2a6d, green: 0x39ff14, blue: 0x2d5bff, yellow: 0xfff01f,
            magenta: 0xff00ff, cyan: 0x00fff0, gray: 0xc8c8c8, orange: 0xff8c00,
        },
    },
    { id: 'matte', kind: 'cubes', name: 'Matte', level: 4 },
    { id: 'aurora', kind: 'stars', name: 'Aurora', level: 6, stars: [0xd6fff2, 0x66ffcc, 0x88ccff] },
    {
        id: 'pastel', kind: 'palette', name: 'Pastel', level: 8, colors: {
            red: 0xff6b8f, green: 0x7ddc6a, blue: 0x7090ff, yellow: 0xfff39a,
            magenta: 0xd69aff, cyan: 0x9aeeff, gray: 0xb0b0b0, orange: 0xffa64d,
        },
    },
    { id: 'glossy', kind: 'cubes', name: 'Glossy', level: 10 },
    { id: 'ember', kind: 'stars', name: 'Ember', level: 12, stars: [0xffeecc, 0xffaa66, 0xff6644] },
    {
        id: 'sunset', kind: 'palette', name: 'Sunset', level: 14, colors: {
            red: 0xe63946, green: 0x6a994e, blue: 0x3d5a80, yellow: 0xffd166,
            magenta: 0x9d4edd, cyan: 0x48cae4, gray: 0x8d99ae, orange: 0xf77f00,
        },
    },
    { id: 'glass', kind: 'cubes', name: 'Glass', level: 17 },
    {
        id: 'ocean', kind: 'palette', name: 'Ocean', level: 20, colors: {
            red: 0xff6b6b, green: 0x3ddc84, blue: 0x1d3fbb, yellow: 0xf4e04d,
            magenta: 0x8e44ad, cyan: 0x5bc0eb, gray: 0xa9b4c2, orange: 0xff9f1c,
        },
    },
];

/** The rewards of one kind, in unlock order. @param {RewardKind} kind */
export const rewardsOf = (kind) => REWARDS.filter(r => r.kind === kind);

/** @param {RewardKind} kind @param {string} id @returns {Reward|undefined} */
export const findReward = (kind, id) => REWARDS.find(r => r.kind === kind && r.id === id);

/** Whether a reward is open at `level`. @param {Reward} reward @param {number} level */
export const isUnlocked = (reward, level) => reward.level <= level;

/**
 * The reward of `kind` to use: the chosen one if it exists and is unlocked at `level`, else Classic
 * (a choice saved before a progress reset, or an unknown id, falls back).
 * @param {RewardKind} kind @param {string} id @param {number} level @returns {Reward}
 */
export function activeReward(kind, id, level) {
    const chosen = findReward(kind, id);
    return chosen && isUnlocked(chosen, level) ? chosen : findReward(kind, 'classic');
}

/** The rewards a rise from level `from` to level `to` unlocks. @param {number} from @param {number} to */
export const rewardsUnlocked = (from, to) => REWARDS.filter(r => r.level > from && r.level <= to);
