/**
 * Board input: raycast picking, and click / right-click / tap handling for select,
 * deselect and swap. The original input code, moved verbatim.
 *
 * @typedef {import('../core/cube.js').LogicalCube} LogicalCube
 */
import * as THREE from 'three';

/** A tap that moves further than this (px) between touchstart and touchend is a drag. */
const TAP_SLOP = 15;
/** ms after a touch during which mouse events are ignored (browsers synthesize them). */
const TOUCH_MOUSE_GUARD = 500;

/** Finds the cube under a screen point. */
export class Picker {
    /**
     * @param {THREE.Camera} camera
     * @param {import('../render/cube-renderer.js').InstancedCubeRenderer} cubeRenderer
     */
    constructor(camera, cubeRenderer) {
        this.camera = camera;
        this.cubeRenderer = cubeRenderer;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
    }

    /**
     * @param {number} clientX @param {number} clientY
     * @returns {{ hit: boolean, cube: LogicalCube|null|undefined }} hit: the ray met a cube mesh
     */
    pick(clientX, clientY) {
        this.mouse.x = (clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(clientY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(this.mouse, this.camera);

        // Raycast against InstancedMeshes
        const intersects = this.raycaster.intersectObjects(this.cubeRenderer.getInteractableMeshes());
        if (intersects.length === 0) return { hit: false, cube: null };
        // Get the LogicalCube from the instance mapping
        return { hit: true, cube: this.cubeRenderer.getCubeFromIntersect(intersects[0]) };
    }
}

/**
 * Listen for board clicks and taps. A click selects a cube, clicks it again to deselect,
 * or clicks another to swap; a click off the board deselects.
 * @param {{ canvas: HTMLCanvasElement, picker: Picker,
 *           state: import('../game/game-state.js').GameState,
 *           turn: import('../game/turn.js').Turn,
 *           sound: { resume(): void },
 *           isBlocked: () => boolean }} deps  isBlocked: a panel is open or replay is on
 */
export function connectInput({ canvas, picker, state, turn, sound, isBlocked }) {
    function handleInput(clientX, clientY) {
        if (state.isProcessing || isBlocked()) return;
        state.hasUserInteracted = true;
        sound.resume();

        const { hit, cube: clickedCube } = picker.pick(clientX, clientY);
        if (hit) {
            if (clickedCube) {
                if (state.selectedCube && state.selectedCube !== clickedCube) {
                    turn.trySwap(state.selectedCube, clickedCube);
                } else if (state.selectedCube === clickedCube) {
                    state.select(null);
                } else {
                    state.select(clickedCube);
                }
            }
        } else {
            state.select(null);
        }
    }

    // Tap/Click logic
    let lastTouchTime = 0, touchStartPos = null;
    window.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('click', e => {
        if (Date.now() - lastTouchTime < TOUCH_MOUSE_GUARD) return;
        handleInput(e.clientX, e.clientY);
    });
    window.addEventListener('mousedown', e => {
        if (e.button === 2) {
            if (Date.now() - lastTouchTime < TOUCH_MOUSE_GUARD) return;
            handleInput(e.clientX, e.clientY);
        }
    });
    canvas.addEventListener('touchstart', e => {
        if (e.target.closest('#settings-overlay') || e.target.closest('#goals-overlay')) return;
        e.preventDefault();
        lastTouchTime = Date.now();
        touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: false });
    canvas.addEventListener('touchend', e => {
        if (!touchStartPos) return;
        e.preventDefault();
        lastTouchTime = Date.now();
        const t = e.changedTouches[0];
        const dist = Math.sqrt(Math.pow(t.clientX - touchStartPos.x, 2) + Math.pow(t.clientY - touchStartPos.y, 2));
        if (dist <= TAP_SLOP) handleInput(t.clientX, t.clientY);
        touchStartPos = null;
    }, { passive: false });
}
