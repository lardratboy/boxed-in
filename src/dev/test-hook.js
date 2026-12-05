/**
 * The dev-only test hook `window.__boxedIn`, used by the parity and smoke tests. Its
 * contract is documented at the top of tests/e2e/driver.js, which builds the same hook
 * for the original. main.js installs it only when import.meta.env.DEV is true, so
 * production builds leave it out.
 */
import * as THREE from 'three';
import { canSwap } from '../core/adjacency.js';

/** @param {import('../core/cube.js').LogicalCube} c */
const ref = (c) => ({ plane: c.plane, gx: c.gridX, gy: c.gridY, gz: c.gridZ });

/**
 * @param {{ board: import('../core/board.js').Board, state: import('../game/game-state.js').GameState,
 *           turn: import('../game/turn.js').Turn, progress: import('../persistence/progress.js').Progress,
 *           families: import('../persistence/families.js').FamilyCollection,
 *           camera: THREE.Camera, rules: { swapMode: string },
 *           cubeRenderer: import('../render/cube-renderer.js').InstancedCubeRenderer, starfield: THREE.Group,
 *           effects: { motionReduced: boolean }, particles: import('../render/particles.js').ParticlePool }} deps
 */
export function installTestHook({ board, state, turn, progress, families, camera, rules, cubeRenderer, starfield, effects, particles }) {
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
        families: () => JSON.parse(JSON.stringify(families.families)),
        selected: () => (state.selectedCube ? ref(state.selectedCube) : null),
        look() {
            const mat = Object.values(cubeRenderer.meshes)[0].material;
            return {
                material: mat.type, shininess: mat.shininess ?? null, transparent: mat.transparent,
                tints: starfield.userData.tints,
                stars: starfield.children.map(l => Array.from(l.geometry.getAttribute('customColor').array.slice(0, 3))),
            };
        },
        motion: () => ({
            reduced: effects.motionReduced, particles: particles.activeCount, stars: starfield.children[2].rotation.y,
        }),
        cubeScreenPos(r) {
            const c = findCube(r);
            if (!c) throw new Error(`cubeScreenPos: cube not found ${JSON.stringify(r)}`);
            const p = new THREE.Vector3(c.position.x, c.position.y, c.position.z).project(camera);
            return { x: (p.x + 1) / 2 * window.innerWidth, y: (-p.y + 1) / 2 * window.innerHeight };
        },
        cubes: () => board.cubes.filter(c => !c.isDying && c.matchPhase === 0)
            .map(c => ({ ...ref(c), colorKey: c.colorKey })),
        canSwap: (a, b) => canSwap(rules.swapMode, findCube(a), findCube(b)),
        isStuck: () => board.isStuck(),
        wouldMatch(a, b) {
            const c1 = findCube(a), c2 = findCube(b);
            [c1.colorKey, c2.colorKey] = [c2.colorKey, c1.colorKey];
            const found = board.findMatches().length > 0;
            [c1.colorKey, c2.colorKey] = [c2.colorKey, c1.colorKey];
            return found;
        },
        swap(move) {
            const a = findCube(move.c1), b = findCube(move.c2);
            if (!a || !b) throw new Error(`swap: cube not found ${JSON.stringify(move)}`);
            turn.trySwap(a, b);
        },
    };
}
