/**
 * The dev-only test hook `window.__boxedIn`, used by the parity and smoke tests. Its
 * contract is documented at the top of tests/e2e/driver.js, which builds the same hook
 * for the original. main.js installs it only when import.meta.env.DEV is true, so
 * production builds leave it out.
 */
import * as THREE from 'three';

/** @param {import('../core/cube.js').LogicalCube} c */
const ref = (c) => ({ plane: c.plane, gx: c.gridX, gy: c.gridY, gz: c.gridZ });

/**
 * @param {{ board: import('../core/board.js').Board, state: import('../game/game-state.js').GameState,
 *           turn: import('../game/turn.js').Turn, progress: import('../persistence/progress.js').Progress,
 *           camera: THREE.Camera }} deps
 */
export function installTestHook({ board, state, turn, progress, camera }) {
    const findCube = (r) => board.cubes.find(c => c.plane === r.plane && c.gridX === r.gx
        && c.gridY === r.gy && c.gridZ === r.gz && !c.isDying && c.matchPhase === 0);
    window.__boxedIn = {
        snapshotBoard: () => board.snapshot(),
        rngState: () => board.rng.getState(),
        score: () => state.score,
        comboLevel: () => state.comboLevel,
        isProcessing: () => state.isProcessing,
        setGameSpeed: (v) => { state.gameSpeed = v; },
        setUserInteracted: (v) => { state.hasUserInteracted = v; },
        progress: () => JSON.parse(JSON.stringify(progress.data)),
        selected: () => (state.selectedCube ? ref(state.selectedCube) : null),
        cubeScreenPos(r) {
            const c = findCube(r);
            if (!c) throw new Error(`cubeScreenPos: cube not found ${JSON.stringify(r)}`);
            const p = new THREE.Vector3(c.position.x, c.position.y, c.position.z).project(camera);
            return { x: (p.x + 1) / 2 * window.innerWidth, y: (-p.y + 1) / 2 * window.innerHeight };
        },
        swap(move) {
            const a = findCube(move.c1), b = findCube(move.c2);
            if (!a || !b) throw new Error(`swap: cube not found ${JSON.stringify(move)}`);
            turn.trySwap(a, b);
        },
    };
}
