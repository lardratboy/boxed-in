// The prototype's script (original/boxed-in.html lines 1285-4017), being taken apart.
// Each Phase 1 step moves code out of here into modules (imported below) until this file
// is gone; see docs/ROADMAP.md. What remains is the original code, unchanged apart from
// using the extracted modules, plus the dev-only test hook at the bottom.
import * as THREE from 'three';
import { SPEED_MAP } from './config.js';
import { Board } from './core/board.js';
import { Emitter } from './game/events.js';
import { GameState } from './game/game-state.js';
import { Turn } from './game/turn.js';
import { Replay } from './game/replay.js';
import { saveReplayLog } from './persistence/replay-log.js';
import { Progress } from './persistence/progress.js';
import { SettingsManager } from './persistence/settings.js';
import { ColorManager } from './persistence/colors.js';
import { trackProgress } from './persistence/track-progress.js';
import { RetroSoundManager } from './audio/sound-manager.js';
import { connectSounds } from './audio/game-sounds.js';
import { createStage, fitCameraToBoard } from './render/scene.js';
import { ParticlePool, connectParticles } from './render/particles.js';
import { createEnhancedStarfield, rotateStarfield } from './render/starfield.js';
import { InstancedCubeRenderer } from './render/cube-renderer.js';
import { CubeAnimator } from './render/cube-animation.js';
import { isOverlayOpen } from './ui/dom.js';
import { Hud, connectHud } from './ui/hud.js';
import { BonusPopups, connectBonuses } from './ui/bonus.js';
import { ShapeToast } from './ui/toast.js';
import { Picker, connectInput } from './ui/input.js';
import { connectKeyboard } from './ui/keyboard.js';
import { connectReplayBar } from './ui/replay-bar.js';
import { DebugBar } from './ui/debug.js';
import { setupSettingsPanel } from './ui/panels/settings.js';
import { setupCollectionPanel } from './ui/panels/collection.js';
import { setupColorsPanel } from './ui/panels/colors.js';
import { setupEffectsPanel } from './ui/panels/effects.js';
import { setupSoundsPanel } from './ui/panels/sounds.js';
import { setupResetDialog } from './ui/panels/reset.js';

// Sound effects: audio/ (driven by turn events; UI clicks call it directly)
const soundManager = new RetroSoundManager();

// ============================================
// GAME STATE & EVENTS
// ============================================
// Score, combo, selection, turn flags and gameSpeed live in game/game-state.js; the turn
// flow (game/turn.js) emits events that the handlers further down turn into DOM and sound.
const events = new Emitter();
const state = new GameState(events);

// ============================================
// PROGRESS (persistence/) + DISCOVERY TOAST (ui/toast.js)
// ============================================
const goalsManager = new Progress();
const toast = new ShapeToast({ shapes: goalsManager.shapes, sound: soundManager });
goalsManager.onDiscover = key => toast.queueToast(key);

// ============================================
// SETTINGS & EFFECTS (read by the render modules below)
// ============================================
const settingsManager = new SettingsManager();

const flairSettings = {
    enabled: settingsManager.get('flairEnabled'),
    spinningCubes: settingsManager.get('flairSpinningCubes'),
    particleDensity: settingsManager.get('flairParticleDensity'),
    gameSpeed: settingsManager.get('flairGameSpeed'),
    textPopups: settingsManager.get('flairTextPopups'),
    starfield: settingsManager.get('flairStarfield'),
    matchFlash: settingsManager.get('flairMatchFlash')
};

// ============================================
// THREE.JS STAGE (render/)
// ============================================
const { scene, camera, renderer } = createStage({
    width: window.innerWidth, height: window.innerHeight, pixelRatio: window.devicePixelRatio,
});
document.body.appendChild(renderer.domElement);

const starfield = createEnhancedStarfield();
scene.add(starfield);

const particles = new ParticlePool(scene, 800, { effects: flairSettings });

const fitCamera = () => fitCameraToBoard(camera, window.innerWidth, window.innerHeight);
setTimeout(fitCamera, 0);

// ============================================
// GAME DATA & RENDERER
// ============================================
// The board reads these settings live (they change from the Settings panel).
const board = new Board({
    get colorKeys() { return gameSettings.activeColorKeys; },
    get minMatchSize() { return gameSettings.minMatchSize; },
});




const colorManager = new ColorManager();
const colorMap = colorManager.getColorMap();
const allColorKeys = Object.keys(colorMap);

// Initialize from saved settings. The Settings panel (ui/panels/settings.js) changes these;
// the board, the turn and the renderer read them live.
const gameSettings = {
    colorCount: settingsManager.get('colorCount'),
    activeColorKeys: null,
    usingNumbers: settingsManager.get('usingNumbers'),
    swapMode: settingsManager.get('swapMode'),
    minMatchSize: settingsManager.get('minMatchSize'),
};
gameSettings.activeColorKeys = allColorKeys.slice(0, gameSettings.colorCount);

// Cubes (render/cube-renderer.js): reads the colors in play and their hex live
const cubeRenderer = new InstancedCubeRenderer(scene, {
    colorKeys: () => gameSettings.activeColorKeys,
    getColor: key => colorManager.getColor(key),
    effects: flairSettings,
});

// ============================================
// GAME LOGIC
// ============================================
state.score = goalsManager.data.stats.lifetimeScore || 0;
const hud = new Hud({ state, effects: flairSettings, progress: goalsManager });

// Apply gameSpeed from flair setting
state.gameSpeed = SPEED_MAP[flairSettings.gameSpeed] || 1.0;

// Apply starfield visibility
starfield.visible = flairSettings.starfield;

// Apply saved sound settings (master switch and per-sound toggles)
soundManager.loadSettings(key => settingsManager.get(key));

// Update textures to match saved symbol setting
cubeRenderer.updateTextures(gameSettings.usingNumbers);

// ============================================
// SEEDED PRNG + MOVE LOG + REPLAY MODE (game/replay.js, ui/replay-bar.js)
// ============================================
let gameSeed = Date.now();

// The turn flow is created below; the replay plays logged moves through it.
const replay = new Replay({ board, state, events, swap: (a, b) => turn.trySwap(a, b), save: saveReplayLog });

function initBoard() {
    // Re-seed PRNG for deterministic replay
    gameSeed = Date.now();
    board.reset(gameSeed);

    // Record initial board state for replay
    replay.startLog(gameSeed, { colorCount: gameSettings.colorCount, minMatchSize: gameSettings.minMatchSize, swapMode: gameSettings.swapMode });
}

initBoard();
hud.renderScore(state.score);

// Turn flow (game/turn.js). The swap mode is read live, as the Settings panel changes it.
const turn = new Turn({ board, state, events, rules: gameSettings });

// Turn events -> sound (audio/), particles (render/), HUD and popups (ui/)
connectSounds(events, soundManager);
connectParticles(events, particles, key => colorMap[key]);
connectHud(events, hud);
connectBonuses(events, new BonusPopups({ state, effects: flairSettings }));

// Replay log: records live moves and board states, and drives animated replay
replay.connect();

// Stats and Collection (after the sound and HUD listeners above; see persistence/track-progress.js)
trackProgress(events, goalsManager);


// ============================================
// UI (ui/)
// ============================================
const picker = new Picker(camera, cubeRenderer);
connectInput({
    canvas: renderer.domElement, picker, state, turn, sound: soundManager,
    isBlocked: () => isOverlayOpen() || replay.active,
});

/** @type {import('./ui/panels/context.js').UiContext} */
const ui = {
    state, sound: soundManager, settings: settingsManager, colors: colorManager, progress: goalsManager,
    effects: flairSettings, gameSettings, allColorKeys, cubeRenderer, starfield, hud,
    resetBoard: initBoard, enterReplayMode: () => replay.enter(),
};
setupSettingsPanel(ui);
const collection = setupCollectionPanel(ui);
setupColorsPanel(ui);
setupEffectsPanel(ui);
setupSoundsPanel(ui);
setupResetDialog(ui, collection);

const debug = new DebugBar(document.getElementById('debug-bar'), picker);
debug.connect();
connectKeyboard({ debug, replay });
connectReplayBar(events, replay);

// Animation Loop
const cubeAnimator = new CubeAnimator(flairSettings);

function animate() {
    requestAnimationFrame(animate);
    
    // Update Logical Cubes
    cubeAnimator.step(board.cubes, performance.now());

    // Render Instanced Meshes
    cubeRenderer.render(board.cubes);
    
    // Particles & Starfield
    particles.update();
    if (starfield.visible) rotateStarfield(starfield);
    
    renderer.render(scene, camera);
}

window.addEventListener('resize', () => { renderer.setSize(window.innerWidth, window.innerHeight); fitCamera(); });

animate();
turn.resolveAtLoad();

// ============================================
// TEST HOOK (dev builds only)
// ============================================
// Contract: tests/e2e/driver.js. Used by the parity and smoke tests.
if (import.meta.env.DEV) {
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
        progress: () => JSON.parse(JSON.stringify(goalsManager.data)),
        selected: () => (state.selectedCube ? { plane: state.selectedCube.plane, gx: state.selectedCube.gridX, gy: state.selectedCube.gridY, gz: state.selectedCube.gridZ } : null),
        cubeScreenPos(ref) {
            const c = findCube(ref);
            if (!c) throw new Error(`cubeScreenPos: cube not found ${JSON.stringify(ref)}`);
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
