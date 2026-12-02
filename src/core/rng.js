/**
 * Seeded randomness for everything that affects the board.
 *
 * Replays and the parity fixtures depend on the exact number and order of calls into
 * these generators: do not add, remove or reorder calls without versioning replays.
 * Cosmetic randomness (particles, starfield, bonus tilt) uses Math.random instead.
 */

/**
 * mulberry32 PRNG. Returns a function yielding floats in [0, 1), with
 * getState()/setState() so replays can resume the stream at any move.
 * @param {number} initialSeed
 * @returns {(() => number) & { getState: () => number, setState: (s: number) => void }}
 */
export function mulberry32(initialSeed) {
    let seed = initialSeed;
    const rng = function() {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    rng.getState = () => seed;
    rng.setState = (s) => { seed = s; };
    return rng;
}

/**
 * Fisher-Yates shuffle into a new array. Makes exactly arr.length - 1 calls to `random`,
 * from the last index down to 1.
 * @template T
 * @param {T[]} arr
 * @param {() => number} random
 * @returns {T[]}
 */
export function shuffle(arr, random) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
