/**
 * The three.js stage: scene, camera, WebGL renderer and lights, plus the camera fit that
 * frames the board on any screen size. The original setup code, moved verbatim.
 */
import * as THREE from 'three';
import { GRID_SIZE, SPACING, OFFSET, WALL_POS } from '../config.js';
import { LIGHT_SCALE, SHADOW_RADIUS, useLegacyOutput } from './legacy-look.js';

/** Minimum gap in px between the board and the screen edges. */
const SCREEN_BORDER = 10;
/** The camera looks at the board's center along this direction (down the corner's diagonal). */
const cameraDirection = new THREE.Vector3(1, 1, 1).normalize();

/**
 * Create the scene, camera and renderer, and light the scene. The caller adds the
 * renderer's canvas to the page.
 * @param {{ width: number, height: number, pixelRatio: number }} viewport
 */
export function createStage({ width, height, pixelRatio }) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    camera.position.set(16, 16, 16);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(pixelRatio, 2));
    renderer.shadowMap.enabled = true;
    useLegacyOutput(renderer); // 0.9's colors and the closest to its soft shadows (2.10)

    return { scene, camera, renderer, lights: addLights(scene) };
}

/**
 * The original lighting: soft ambient, a shadow-casting key light, blue fill, pink rim.
 * Intensities are 0.9's, in r128's units (LIGHT_SCALE).
 */
export function addLights(scene) {
    // Reduced ambient light to make shadows more visible
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4 * LIGHT_SCALE);
    scene.add(ambientLight);

    // Main directional light (from camera direction - top-right-front)
    const mainLight = new THREE.DirectionalLight(0xffffff, 0.7 * LIGHT_SCALE);
    mainLight.position.set(15, 20, 15);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.width = 2048;
    mainLight.shadow.mapSize.height = 2048;
    mainLight.shadow.camera.near = 1;
    mainLight.shadow.camera.far = 50;
    mainLight.shadow.camera.left = -15;
    mainLight.shadow.camera.right = 15;
    mainLight.shadow.camera.top = 15;
    mainLight.shadow.camera.bottom = -15;
    mainLight.shadow.bias = -0.001;
    mainLight.shadow.radius = SHADOW_RADIUS; // 0.9 set 2, which its soft shadow filter ignored
    scene.add(mainLight);

    // Fill light from opposite side (softer)
    const fillLight = new THREE.DirectionalLight(0x4488ff, 0.3 * LIGHT_SCALE);
    fillLight.position.set(-10, 5, -10);
    scene.add(fillLight);

    // Rim light from below for depth
    const rimLight = new THREE.DirectionalLight(0xff88ff, 0.15 * LIGHT_SCALE);
    rimLight.position.set(0, -10, 0);
    scene.add(rimLight);

    return { ambientLight, mainLight, fillLight, rimLight };
}

/** World-space box around all three walls. */
export function getBoardBounds() {
    const min = WALL_POS, max = GRID_SIZE * SPACING + OFFSET;
    return { min: new THREE.Vector3(min, min, min), max: new THREE.Vector3(max, max, max) };
}

const boardBounds = getBoardBounds();
const cameraTarget = new THREE.Vector3().addVectors(boardBounds.min, boardBounds.max).multiplyScalar(0.5);

/**
 * Move the camera along its diagonal to the closest distance at which the whole board
 * fits the screen, inside SCREEN_BORDER and a top margin for the HUD (binary search).
 * @param {THREE.PerspectiveCamera} camera @param {number} sw screen width @param {number} sh screen height
 */
export function fitCameraToBoard(camera, sw, sh) {
    const bounds = getBoardBounds();
    camera.aspect = sw / sh;
    camera.updateProjectionMatrix();
    const safeLeft = SCREEN_BORDER, safeRight = sw - SCREEN_BORDER;
    const topPad = Math.min(100, sh * 0.12), safeTop = SCREEN_BORDER + topPad, safeBottom = sh - SCREEN_BORDER;

    // Corners of bounding box
    const corners = [
        new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z), new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
        new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.min.z), new THREE.Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
        new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.min.z), new THREE.Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
        new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.min.z), new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
    ];

    let minDist = 5, maxDist = 50, distance;
    for (let i = 0; i < 20; i++) {
        distance = (minDist + maxDist) / 2;
        camera.position.copy(cameraDirection).multiplyScalar(distance).add(cameraTarget);
        camera.lookAt(cameraTarget);
        camera.updateMatrixWorld();
        camera.updateProjectionMatrix();
        let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
        corners.forEach(c => {
            const p = c.clone().project(camera);
            const sx = (p.x + 1) / 2 * sw, sy = (-p.y + 1) / 2 * sh;
            sMinX = Math.min(sMinX, sx); sMaxX = Math.max(sMaxX, sx); sMinY = Math.min(sMinY, sy); sMaxY = Math.max(sMaxY, sy);
        });
        if (sMinX >= safeLeft && sMaxX <= safeRight && sMinY >= safeTop && sMaxY <= safeBottom) maxDist = distance;
        else minDist = distance;
    }
    distance = maxDist * 1.01;
    camera.position.copy(cameraDirection).multiplyScalar(distance).add(cameraTarget);
    camera.lookAt(cameraTarget);
    camera.updateMatrixWorld();
}

/**
 * Fit the camera once the page has laid out (next task), and refit with the renderer's size on
 * every window resize. The original's startup fit and resize handler.
 * @param {THREE.WebGLRenderer} renderer @param {THREE.PerspectiveCamera} camera
 */
export function keepCameraFitted(renderer, camera) {
    const fitCamera = () => fitCameraToBoard(camera, window.innerWidth, window.innerHeight);
    setTimeout(fitCamera, 0);
    window.addEventListener('resize', () => { renderer.setSize(window.innerWidth, window.innerHeight); fitCamera(); });
}
