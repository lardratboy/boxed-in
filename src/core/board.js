/**
 * The board: every cube, the per-row indexes gravity works on, and the seeded RNG that
 * picks every color. Pure (no DOM, WebGL, timers or Math.random); the game drives it.
 *
 * Methods marked "original" are the prototype's functions, moved verbatim with its
 * globals mapped to board state (logicalCubes -> this.cubes, gameRandom() -> this.random(),
 * activeColorKeys -> this.rules.colorKeys). Their RNG call order must not change.
 *
 * @typedef {'left'|'right'|'floor'} Plane
 * @typedef {{ plane: Plane, gx: number, gy: number, gz: number }} CubeRef
 * @typedef {(string|null)[]} Snapshot  75 color keys: left (y, z), right (y, x), floor (x, z)
 */
import { GRID_SIZE, SPACING, OFFSET, WALL_POS, SPAWN_INDEX } from '../config.js';
import { LogicalCube, Vec3 } from './cube.js';
import { mulberry32 } from './rng.js';
import { findMatches, detectLineClears, pickSmartColor } from './matching.js';
import { CELLS, hasMatchingSwap, reshuffle } from './moves.js';

/** World position of a grid index: a face's fixed coordinate (-1) is its wall. */
const worldPos = (grid) => (grid === -1 ? WALL_POS : grid * SPACING + OFFSET);

export class Board {
    /**
     * @param {{ colorKeys: string[], minMatchSize: number, swapMode?: 'neumann'|'moore'|'free' }} rules
     *   read on every use, so the game can pass getters and change settings without telling the
     *   board. swapMode decides when the board is stuck (2.15); without it, swaps are 4-neighbor.
     */
    constructor(rules) {
        this.rules = rules;
        /** @type {LogicalCube[]} */
        this.cubes = [];
        // Live cubes by row: left/right walls by gridY, floor strips by gridX.
        this.leftWallRows = [[], [], [], [], []];
        this.rightWallRows = [[], [], [], [], []];
        this.floorStrips = [[], [], [], [], []];
        this.seed = 0;
        this.rng = mulberry32(0);
    }

    /** Next number from the board's RNG. */
    random() { return this.rng(); }

    /**
     * Start a new board: reseed, fill all 75 cells with random colors, then resolve any
     * matches without scoring (original initBoard, minus the replay log). A deal that is
     * stuck is reshuffled at once (2.15), so a game never starts stuck.
     * @param {number} seed
     */
    reset(seed) {
        this.seed = seed;
        this.rng = mulberry32(seed);

        this.cubes = [];
        this.leftWallRows = [[],[],[],[],[]]; this.rightWallRows = [[],[],[],[],[]]; this.floorStrips = [[],[],[],[],[]];
        for (let y = 0; y < GRID_SIZE; y++) for (let z = 0; z < GRID_SIZE; z++) this.createCube(WALL_POS, y * SPACING + OFFSET, z * SPACING + OFFSET, 'left', y);
        for (let y = 0; y < GRID_SIZE; y++) for (let x = 0; x < GRID_SIZE; x++) this.createCube(x * SPACING + OFFSET, y * SPACING + OFFSET, WALL_POS, 'right', y);
        for (let x = 0; x < GRID_SIZE; x++) for (let z = 0; z < GRID_SIZE; z++) this.createCube(x * SPACING + OFFSET, WALL_POS, z * SPACING + OFFSET, 'floor', x);

        // Let the game play itself until stable — no matches remain
        this.settle();
        if (this.isStuck()) {
            this.reshuffle();
            this.cubes.forEach(c => c.position.copy(c.targetPos));
        }
    }

    /**
     * Is the board stuck: no match on it, and no legal swap (under rules.swapMode) that makes one?
     * (core/moves.js)
     */
    isStuck() {
        return !hasMatchingSwap(this.snapshot(), this.rules.minMatchSize, this.rules.swapMode);
    }

    /**
     * Reshuffle a stuck board (core/moves.js): every live cube moves to another cell, keeping its
     * color, so that no match stands and some legal swap makes one. Cubes get new target
     * positions and slide there. Draws on the board's RNG: one Fisher-Yates shuffle per deal tried.
     */
    reshuffle() {
        const live = c => !c.isDying && c.matchPhase === 0;
        const cubes = CELLS.map(cell => this.cubes.find(c => live(c) && c.plane === cell.plane
            && c.gridX === cell.gridX && c.gridY === cell.gridY && c.gridZ === cell.gridZ));
        const colors = cubes.map(c => (c ? c.colorKey : null));
        const from = reshuffle(colors, this.rules.minMatchSize, this.rules.swapMode, () => this.random());
        from.forEach((source, i) => {
            if (source === -1) return;
            const cube = cubes[source], cell = CELLS[i];
            Object.assign(cube, { plane: cell.plane, gridX: cell.gridX, gridY: cell.gridY, gridZ: cell.gridZ });
            cube.targetPos.x = worldPos(cell.gridX);
            cube.targetPos.y = worldPos(cell.gridY);
            cube.targetPos.z = worldPos(cell.gridZ);
        });
        this.updateRowArrays();
    }

    /** Matched groups among live cubes, per the current rules. */
    findMatches() { return findMatches(this.cubes, this.rules.minMatchSize); }

    /** Full lines among cubes being cleared. */
    detectLineClears() { return detectLineClears(this.cubes); }

    /** Refill color for a cell, from the board's RNG. */
    pickSmartColor(plane, gx, gy, gz) {
        return pickSmartColor(this.cubes, this.rules.colorKeys, this.rules.minMatchSize, () => this.random(), plane, gx, gy, gz);
    }

    /**
     * Swap two cubes: exchange their grid cells, faces and target positions, then
     * reindex rows (the logical half of the original trySwap).
     * @param {LogicalCube} c1 @param {LogicalCube} c2
     */
    swap(c1, c2) {
        const tempTarget = c1.targetPos.clone();
        c1.targetPos.copy(c2.targetPos);
        c2.targetPos.copy(tempTarget);

        // Swap logical props
        const props = ['gridX', 'gridY', 'gridZ', 'plane'];
        props.forEach(k => { const tmp = c1[k]; c1[k] = c2[k]; c2[k] = tmp; });

        this.updateRowArrays();
    }

    /**
     * The live cube at a cell, or undefined.
     * @param {CubeRef} ref
     */
    find(ref) {
        return this.cubes.find(c => c.plane === ref.plane && c.gridX === ref.gx && c.gridY === ref.gy
            && c.gridZ === ref.gz && !c.isDying && c.matchPhase === 0);
    }

    /** Original. Add a cube at world (x, y, z); refills pass finalGridPos to get a smart color. */
    createCube(x, y, z, plane, indexKey = null, finalGridPos = null) {
        const colorKey = finalGridPos
            ? this.pickSmartColor(plane, finalGridPos.gridX, finalGridPos.gridY, finalGridPos.gridZ)
            : this.rules.colorKeys[Math.floor(this.random() * this.rules.colorKeys.length)];

        const target = new Vec3(x, y, z);
        const gridX = Math.round((x - OFFSET) / SPACING);
        const gridY = Math.round((y - OFFSET) / SPACING);
        const gridZ = Math.round((z - OFFSET) / SPACING);

        const cube = new LogicalCube(gridX, gridY, gridZ, plane, colorKey, target);

        this.cubes.push(cube);
        if (indexKey !== null) {
            if (plane === 'left') this.leftWallRows[indexKey].push(cube);
            else if (plane === 'right') this.rightWallRows[indexKey].push(cube);
            else if (plane === 'floor') this.floorStrips[indexKey].push(cube);
        }
        return cube;
    }

    /** Original. Rebuild the row indexes from live cubes. */
    updateRowArrays() {
        this.leftWallRows = [[], [], [], [], []];
        this.rightWallRows = [[], [], [], [], []];
        this.floorStrips = [[], [], [], [], []];

        this.cubes.filter(c => !c.isDying && c.matchPhase === 0).forEach(c => {
            if (c.plane === 'left') this.leftWallRows[c.gridY].push(c);
            else if (c.plane === 'right') this.rightWallRows[c.gridY].push(c);
            else this.floorStrips[c.gridX].push(c);
        });
    }

    /**
     * Original. Compact each row toward index 0 (left wall and floor along z, right wall
     * along x), then refill the far end with new cubes that slide in from SPAWN_INDEX.
     * Each refill's smart color is picked for its final cell, given with the wall's real
     * fixed coordinate (-1). The original passed 0 there, so its smart refill never saw
     * neighbors on the same wall, only those across an edge (fixed in 2.5).
     */
    applyGravity() {
        // Left Wall
        this.leftWallRows.forEach((row, y) => {
            const sorted = row.sort((a, b) => a.gridZ - b.gridZ);
            let nextZ = 0;
            sorted.forEach(c => {
                if (c.gridZ !== nextZ) { c.gridZ = nextZ; c.targetPos.z = nextZ * SPACING + OFFSET; }
                nextZ++;
            });
            while (sorted.length < GRID_SIZE) {
                const newZ = sorted.length;
                // Pass null for indexKey to avoid double-push (sorted === this.leftWallRows[y])
                const c = this.createCube(WALL_POS, y * SPACING + OFFSET, SPAWN_INDEX * SPACING + OFFSET, 'left', null, { gridX: -1, gridY: y, gridZ: newZ });
                c.gridZ = newZ; c.targetPos.z = newZ * SPACING + OFFSET;
                sorted.push(c);
            }
        });
        // Right Wall
        this.rightWallRows.forEach((row, y) => {
            const sorted = row.sort((a, b) => a.gridX - b.gridX);
            let nextX = 0;
            sorted.forEach(c => {
                if (c.gridX !== nextX) { c.gridX = nextX; c.targetPos.x = nextX * SPACING + OFFSET; }
                nextX++;
            });
            while (sorted.length < GRID_SIZE) {
                const newX = sorted.length;
                // Pass null for indexKey to avoid double-push (sorted === this.rightWallRows[y])
                const c = this.createCube(SPAWN_INDEX * SPACING + OFFSET, y * SPACING + OFFSET, WALL_POS, 'right', null, { gridX: newX, gridY: y, gridZ: -1 });
                c.gridX = newX; c.targetPos.x = newX * SPACING + OFFSET;
                sorted.push(c);
            }
        });
        // Floor
        this.floorStrips.forEach((strip, x) => {
            const sorted = strip.sort((a, b) => a.gridZ - b.gridZ);
            let nextZ = 0;
            sorted.forEach(c => {
                if (c.gridZ !== nextZ) { c.gridZ = nextZ; c.targetPos.z = nextZ * SPACING + OFFSET; }
                nextZ++;
            });
            while (sorted.length < GRID_SIZE) {
                const newZ = sorted.length;
                // Pass null for indexKey to avoid double-push (sorted === this.floorStrips[x])
                const c = this.createCube(x * SPACING + OFFSET, WALL_POS, SPAWN_INDEX * SPACING + OFFSET, 'floor', null, { gridX: x, gridY: -1, gridZ: newZ });
                c.gridZ = newZ; c.targetPos.z = newZ * SPACING + OFFSET;
                sorted.push(c);
            }
        });
        this.updateRowArrays();
    }

    /**
     * Original settleBoard. Repeatedly remove all matches and apply gravity, with no
     * scoring or animation, until none remain (max 100 rounds).
     * @returns {number} rounds that had matches (new: the original returned nothing)
     */
    settle() {
        let rounds = 0;
        const maxRounds = 100;

        while (rounds < maxRounds) {
            const matches = this.findMatches();
            if (matches.length === 0) break;

            // Remove matched cubes — no animation, no scoring, no sounds
            matches.forEach(group => {
                group.forEach(c => {
                    const idx = this.cubes.indexOf(c);
                    if (idx !== -1) this.cubes.splice(idx, 1);
                });
            });

            // Rebuild row arrays, apply gravity (creates new cubes), rebuild again
            this.updateRowArrays();
            this.applyGravity();
            this.updateRowArrays();

            // Snap all cube positions to their targets (no animation loop running)
            this.cubes.forEach(c => c.position.copy(c.targetPos));

            rounds++;
        }

        return rounds;
    }

    /** Original snapshotBoard. Live cubes' colors in Snapshot order. @returns {Snapshot} */
    snapshot() {
        const snap = [];
        for (const face of ['left', 'right', 'floor']) {
            for (let a = 0; a < GRID_SIZE; a++) {
                for (let b = 0; b < GRID_SIZE; b++) {
                    const cube = this.cubes.find(c =>
                        c.plane === face && !c.isDying && c.matchPhase === 0 &&
                        ((face === 'left'  && c.gridY === a && c.gridZ === b) ||
                         (face === 'right' && c.gridY === a && c.gridX === b) ||
                         (face === 'floor' && c.gridX === a && c.gridZ === b))
                    );
                    snap.push(cube ? cube.colorKey : null);
                }
            }
        }
        return snap;
    }

    /** Original. */
    createCubeFromSnapshot(face, a, b, colorKey) {
        let x, y, z, gridX, gridY, gridZ;
        if (face === 'left') {
            x = WALL_POS; y = a * SPACING + OFFSET; z = b * SPACING + OFFSET;
            gridX = -1; gridY = a; gridZ = b;
        } else if (face === 'right') {
            x = b * SPACING + OFFSET; y = a * SPACING + OFFSET; z = WALL_POS;
            gridX = b; gridY = a; gridZ = -1;
        } else {
            x = a * SPACING + OFFSET; y = WALL_POS; z = b * SPACING + OFFSET;
            gridX = a; gridY = -1; gridZ = b;
        }
        const target = new Vec3(x, y, z);
        const cube = new LogicalCube(gridX, gridY, gridZ, face, colorKey, target);
        this.cubes.push(cube);
        return cube;
    }

    /** Original. Replace every cube with the snapshot's. @param {Snapshot} snap */
    restoreSnapshot(snap) {
        this.cubes = [];
        this.leftWallRows = [[], [], [], [], []];
        this.rightWallRows = [[], [], [], [], []];
        this.floorStrips = [[], [], [], [], []];

        let idx = 0;
        for (const face of ['left', 'right', 'floor']) {
            for (let a = 0; a < GRID_SIZE; a++) {
                for (let b = 0; b < GRID_SIZE; b++) {
                    const colorKey = snap[idx++];
                    if (colorKey) this.createCubeFromSnapshot(face, a, b, colorKey);
                }
            }
        }
        this.updateRowArrays();
    }
}
