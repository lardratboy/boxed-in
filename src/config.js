/**
 * Game constants. Values are the prototype's (build 0.9) unless a Phase 2 step added them.
 */

/** Cells per side of each wall. */
export const GRID_SIZE = 5;
/** World units between neighboring cube centers. */
export const SPACING = 1.1;
/** World position of grid index 0 along a face axis: world = grid * SPACING + OFFSET. */
export const OFFSET = 0.5;
/** World position of each wall on its fixed axis (left: x, right: z, floor: y). */
export const WALL_POS = -0.6;
/** Grid index, along the gravity axis, where refill cubes appear before sliding in. */
export const SPAWN_INDEX = GRID_SIZE + 2;

/**
 * Every cube color, in play order: a game with N colors uses the first N. Also the
 * order of the Colors panel and of saved colors (localStorage 'boxedIn_colors').
 */
export const COLOR_KEYS = ['red', 'green', 'blue', 'yellow', 'magenta', 'orange', 'gray', 'cyan'];

/** Multiplier for every gameplay timer, per the Effects panel's Game Speed setting. */
export const SPEED_MAP = { fast: 0.6, normal: 1.0, relaxed: 1.6 };

/** Chance that a refill avoids colors that would make an immediate match. */
export const SMART_COLOR_ODDS = 0.75;

/**
 * Deals a stuck board's reshuffle may try (2.15). A deal fails when it leaves a match standing or
 * no legal swap makes one; nearly every deal succeeds, so this only bounds a pathological board.
 */
export const RESHUFFLE_TRIES = 20;

/** Bonus points. Chains also score cubesCleared x comboLevel. */
export const SCORE = {
    boxedIn: 500,       // the three corner cubes all cleared in one round
    tripleThreat: 250,  // one round's matches touch all three faces
    smartMove: 50,      // both swapped cubes are part of the first match
    perLineClear: 200,  // per full row/column cleared on a face
    panelClear: 1000,   // a whole 5x5 face cleared in one round
};

/** Turn-flow delays in ms at gameSpeed 1 (each is multiplied by gameSpeed, except initialResolve). */
export const TIMING = {
    swapToMatch: 300,     // swap animation before matches are checked
    highlight: 200,       // matched cubes highlight, then inflate
    pop: 300,             // inflate, then pop (particles, sound, start shrinking)
    clear: 600,           // pop, then remove cubes and apply gravity
    nextRound: 350,       // gravity, then check for chain matches
    initialResolve: 800,  // one-shot check after page load (not scaled)
    shuffle: 700,         // a stuck board (2.15): its notice shows, then the cubes reshuffle
    shuffleSettle: 700,   // the reshuffled cubes slide to their cells, then the turn ends
};

/** Scale of the selected cube (the renderer eases toward it). */
export const SELECTED_SCALE = 1.15;

/** Symbols drawn on cube faces (Settings > Symbols: letters or numbers), by color. */
export const COLOR_LETTERS = { red: 'A', green: 'B', blue: 'C', yellow: 'D', magenta: 'E', orange: 'F', gray: 'G', cyan: 'H' };
export const COLOR_NUMBERS = { red: '1', green: '2', blue: '3', yellow: '4', magenta: '5', orange: '6', gray: '7', cyan: '8' };

/** The shape-family Collection (2.4). */
export const COLLECTION = {
    saveDelayMs: 1000,  // families save at most this long after a find (and at once on pagehide)
    toastMaxCells: 5,   // a new family up to this size gets its own toast (as do named and corner ones);
                        // bigger new families share one "+N new shapes" toast
    toastMaxWaiting: 2, // ...and so does every new family while this many toasts already wait their turn
    pageSize: 48,       // Collection cards rendered at a time; more render as the list scrolls
};

/** The fade at the bottom of a panel's list while it has more below (2.14, ui/scroll-fade.js). */
export const SCROLL_FADE = {
    slackPx: 1,         // a list within this of its end counts as at the end (fractional scroll positions)
};

/** Personal records (2.7): the best single move by points, by chain length and by cubes cleared. */
export const RECORDS = {
    // A beaten record is celebrated only once the record it beats is at least this, so the first
    // moves of a new player, which set every record, pass quietly. maxCombo's is the combo teaser's.
    celebrateFrom: { bestMovePoints: 200, maxCombo: 3, bestMoveCubes: 15 },
    showMs: 3000,       // how long the celebration stays on screen (real time, like the toasts)
};

/**
 * Levels (2.8) on the lifetime score: level L takes pointsPerStep × (L-1)·L/2 points, so each
 * level costs pointsPerStep more than the one before (level 2 at 300, 5 at 3,000, 10 at 13,500,
 * 20 at 57,000). Default settings score about 40 points a move (fixtures, 2.5's refill).
 */
export const LEVELS = {
    pointsPerStep: 300,
};
