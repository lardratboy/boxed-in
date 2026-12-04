/**
 * What the how-to-play screen says (2.6), as data: its sections, built from the rules in play
 * (match size, swap mode) and the bonus points in config.js, so the text never disagrees with
 * the game. No DOM: ui/panels/how-to-play.js draws it.
 *
 * @typedef {{ name: string, points: string, text: string }} BonusLine
 * @typedef {{ id: string, title: string, lines: string[], bonuses?: BonusLine[], diagram?: boolean }} Section
 */
import { SCORE } from '../config.js';

/** Which cubes a selected cube can swap with, by swap mode (Settings > Swap Mode). */
const SWAP_TARGETS = {
    neumann: 'a cube right next to it (above, below or beside)',
    moore: 'a cube next to it (diagonals too)',
    free: 'any other cube',
};

/**
 * @param {{ minMatchSize: number, swapMode: string }} rules  the rules in play now
 * @returns {Section[]}
 */
export function howToPlaySections({ minMatchSize, swapMode }) {
    const target = SWAP_TARGETS[swapMode] ?? SWAP_TARGETS.neumann;
    return [
        {
            id: 'swap',
            title: 'Swap',
            lines: [
                `Tap or click a cube to select it, then tap ${target} to swap the two. Tap it again to let go.`,
                'The three walls meet at a corner, and their edges join: a cube on the edge of one wall is next to the cube across the edge.',
                'Settings › Swap Mode changes which cubes you can swap.',
            ],
            diagram: true,
        },
        {
            id: 'match',
            title: `Match ${minMatchSize} or more`,
            lines: [
                `When ${minMatchSize} or more cubes of one color touch side by side, on one wall or across an edge, they clear.`,
                'New cubes slide in from the far edge to fill the gaps.',
                'Settings › Match Size sets how many it takes.',
            ],
        },
        {
            id: 'chain',
            title: 'Chains',
            lines: [
                'If the cubes that slide in make new matches, those clear too, and the chain goes on.',
                'A turn scores every cube it cleared times the number of rounds in its chain, so long chains score big.',
            ],
        },
        {
            id: 'bonus',
            title: 'Bonuses',
            lines: [],
            bonuses: [
                { name: 'Smart Move', points: `+${SCORE.smartMove}`, text: 'both cubes you swapped are in the match' },
                { name: 'Line Clear', points: `+${SCORE.perLineClear} each`, text: 'a whole row or column of a wall clears at once' },
                { name: 'Triple Threat', points: `+${SCORE.tripleThreat}`, text: 'one round of matches touches all three walls' },
                { name: 'Boxed In', points: `+${SCORE.boxedIn}`, text: 'the three cubes in the corner clear together' },
                { name: 'Panel Clear', points: `+${SCORE.panelClear}`, text: 'a whole wall clears at once' },
            ],
        },
        {
            id: 'collection',
            title: 'Collection',
            lines: [
                'Every match is collected by its shape: lines, Ls, Ts, squares and many more, even shapes folded over an edge or wrapped around the corner.',
                'Open 📖 Collection in the menu to see each shape and the colors, turns and walls you have found it in. There is always another one to find.',
            ],
        },
        {
            id: 'endless',
            title: 'No game over',
            lines: [
                'Play as long as you like: your score keeps adding up from game to game.',
                'If no swap can make a match, the cubes reshuffle by themselves, so the board never leaves you stuck.',
                'Your best move by points, your longest combo and the most cubes you have cleared in one move are your records. Beat one and the game cheers; the Collection lists them.',
                'Your score also raises your level, shown under it. Levels unlock new color palettes, cube styles and starfields: pick them in ⭐ Level & Rewards in the menu.',
                'On a keyboard, R replays your last moves (← and → step through them, Space plays them).',
            ],
        },
    ];
}
