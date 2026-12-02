// The prototype's script (original/boxed-in.html lines 1285-4017), being taken apart.
// Each Phase 1 step moves code out of here into modules (imported below) until this file
// is gone; see docs/ROADMAP.md. What remains is the original code, unchanged apart from
// using the extracted modules, plus the dev-only test hook at the bottom.
import * as THREE from 'three';
import { SPEED_MAP } from './config.js';
import { Board } from './core/board.js';
import { Emitter, EVENTS } from './game/events.js';
import { GameState } from './game/game-state.js';
import { Turn } from './game/turn.js';
import { STORAGE_KEYS } from './persistence/storage.js';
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
// SEEDED PRNG (Replay System — Phase 1)
// ============================================

let gameSeed = Date.now();


// ============================================
// MOVE LOG & SNAPSHOTS (Replay System — Phase 2)
// ============================================
const moveLog = {
    seed: gameSeed,
    settings: {},
    moves: [],
    snapshots: [],
    scores: [],
    rngStates: [],
    maxWindow: 25
};




function initMoveLog() {
    moveLog.seed = gameSeed;
    moveLog.settings = { colorCount: gameSettings.colorCount, minMatchSize: gameSettings.minMatchSize, swapMode: gameSettings.swapMode };
    moveLog.moves = [];
    moveLog.snapshots = [board.snapshot()];
    moveLog.scores = [state.score];
    moveLog.rngStates = [board.rng.getState()];
}

function recordMove(c1, c2) {
    moveLog.moves.push({
        c1: { plane: c1.plane, gx: c1.gridX, gy: c1.gridY, gz: c1.gridZ },
        c2: { plane: c2.plane, gx: c2.gridX, gy: c2.gridY, gz: c2.gridZ }
    });
}

function recordSnapshot() {
    moveLog.snapshots.push(board.snapshot());
    moveLog.scores.push(state.score);
    moveLog.rngStates.push(board.rng.getState());
    // Trim to sliding window
    while (moveLog.moves.length > moveLog.maxWindow) {
        moveLog.moves.shift();
        moveLog.snapshots.shift();
        moveLog.scores.shift();
        moveLog.rngStates.shift();
    }
}

function saveMoveLog() {
    try {
        localStorage.setItem(STORAGE_KEYS.replay, JSON.stringify(moveLog));
    } catch (e) { console.warn('Failed to save replay:', e); }
}

// ============================================
// REPLAY MODE (Replay System — Phase 3)
// ============================================
let replayMode = false;
let replayIndex = 0;
let replayData = null;
let liveStateSnapshot = null;
let liveScore = 0;

function enterReplayMode() {
    if (replayMode || state.isProcessing) return;
    if (moveLog.snapshots.length < 2) {
        console.log('Not enough moves to replay');
        return;
    }
    
    // Save live state so we can restore on exit
    liveStateSnapshot = board.snapshot();
    liveScore = state.score;
    
    replayMode = true;
    replayData = moveLog;
    replayIndex = replayData.snapshots.length - 1; // start at latest
    
    board.restoreSnapshot(replayData.snapshots[replayIndex]);
    
    const slider = document.getElementById('replay-slider');
    slider.min = 0;
    slider.max = replayData.snapshots.length - 1;
    slider.value = replayIndex;
    
    document.getElementById('replay-bar').classList.add('active');
    updateReplayDisplay();
}

function exitReplayMode() {
    if (!replayMode) return;
    replayMode = false;
    replayAutoPlaying = false;
    if (state.replayAnimating && savedGameSpeed !== null) { state.gameSpeed = savedGameSpeed; savedGameSpeed = null; }
    state.replayAnimating = false;
    replayData = null;
    
    // Restore live game state
    if (liveStateSnapshot) {
        board.restoreSnapshot(liveStateSnapshot);
        liveStateSnapshot = null;
    }
    state.score = liveScore;
    hud.setScore(state.score);
    
    document.getElementById('replay-bar').classList.remove('active');
    document.getElementById('replay-move-indicator').classList.remove('active');
}

function playFromHere() {
    if (!replayMode || !replayData) return;
    
    // Restore board at this point
    board.restoreSnapshot(replayData.snapshots[replayIndex]);
    
    // Restore PRNG so new cube spawns are deterministic from this fork
    if (replayData.rngStates && replayData.rngStates[replayIndex] !== undefined) {
        board.rng.setState(replayData.rngStates[replayIndex]);
    }
    
    // Set score to historical value at this point
    state.score = replayData.scores[replayIndex] || 0;
    hud.setScore(state.score);
    
    // Truncate moveLog to this fork point — new moves append from here
    moveLog.seed = replayData.seed;
    moveLog.settings = replayData.settings;
    moveLog.moves = replayData.moves.slice(0, replayIndex);
    moveLog.snapshots = replayData.snapshots.slice(0, replayIndex + 1);
    moveLog.scores = replayData.scores.slice(0, replayIndex + 1);
    moveLog.rngStates = replayData.rngStates ? replayData.rngStates.slice(0, replayIndex + 1) : [];
    
    // Exit replay without restoring live state
    replayMode = false;
    replayAutoPlaying = false;
    if (state.replayAnimating && savedGameSpeed !== null) { state.gameSpeed = savedGameSpeed; savedGameSpeed = null; }
    state.replayAnimating = false;
    replayData = null;
    liveStateSnapshot = null;
    
    document.getElementById('replay-bar').classList.remove('active');
    document.getElementById('replay-move-indicator').classList.remove('active');
    
    state.isProcessing = false;
    state.hasUserInteracted = true;
}

function replayJump(index) {
    if (!replayData) return;
    replayIndex = Math.max(0, Math.min(replayData.snapshots.length - 1, index));
    board.restoreSnapshot(replayData.snapshots[replayIndex]);
    updateReplayDisplay();
    
    // Show historical score
    if (replayData.scores[replayIndex] !== undefined) {
        const histScore = replayData.scores[replayIndex];
        hud.renderScore(histScore);
    }
}

function replayStep(delta) {
    const newIndex = replayIndex + delta;
    if (newIndex < 0 || newIndex >= replayData.snapshots.length) return;
    replayJump(newIndex);
    
    // Highlight the move that led to this state
    if (delta > 0 && replayIndex > 0) highlightMove(replayIndex);
    if (delta < 0) highlightMove(replayIndex + 1);
}

function highlightMove(moveIndex) {
    if (!replayData || moveIndex < 1 || moveIndex > replayData.moves.length) {
        document.getElementById('replay-move-indicator').classList.remove('active');
        return;
    }
    const move = replayData.moves[moveIndex - 1];
    
    // Find and pulse the two swapped cubes
    const cube1 = board.cubes.find(c => c.plane === move.c1.plane &&
        c.gridX === move.c1.gx && c.gridY === move.c1.gy && c.gridZ === move.c1.gz);
    const cube2 = board.cubes.find(c => c.plane === move.c2.plane &&
        c.gridX === move.c2.gx && c.gridY === move.c2.gy && c.gridZ === move.c2.gz);
    
    // Pulse scale to indicate swapped cubes
    [cube1, cube2].forEach(c => {
        if (!c) return;
        c.isSelected = true;
        setTimeout(() => { c.isSelected = false; }, 600);
    });
    
    // Show move indicator text
    const indicator = document.getElementById('replay-move-indicator');
    const face1 = move.c1.plane, face2 = move.c2.plane;
    indicator.textContent = face1 === face2 ? `swap on ${face1}` : `swap ${face1} ↔ ${face2}`;
    indicator.classList.add('active');
    setTimeout(() => indicator.classList.remove('active'), 800);
}

function updateReplayDisplay() {
    const total = replayData.snapshots.length - 1;
    document.getElementById('replay-label').textContent = `Move ${replayIndex} / ${total}`;
    document.getElementById('replay-slider').value = replayIndex;
}

// ============================================
// ANIMATED REPLAY & AUTO-PLAY (Phase 4)
// ============================================
let replayAutoPlaying = false;
let playbackCoefficient = 1;
let savedGameSpeed = null;
const playbackSpeeds = [0.25, 0.5, 1, 2, 4, 8];
let playbackSpeedIndex = 2; // default 1×

function replayAnimatedStep() {
    if (!replayMode || !replayData) return;
    if (state.replayAnimating) return;
    if (replayIndex >= replayData.snapshots.length - 1) {
        replayAutoPlaying = false;
        updateAutoPlayButton();
        return;
    }
    
    // Load board state at current index (before the move)
    board.restoreSnapshot(replayData.snapshots[replayIndex]);
    
    // Find the cubes to swap
    const move = replayData.moves[replayIndex];
    if (!move) { replayAutoPlaying = false; updateAutoPlayButton(); return; }
    
    const cube1 = board.cubes.find(c => c.plane === move.c1.plane &&
        c.gridX === move.c1.gx && c.gridY === move.c1.gy && c.gridZ === move.c1.gz);
    const cube2 = board.cubes.find(c => c.plane === move.c2.plane &&
        c.gridX === move.c2.gx && c.gridY === move.c2.gy && c.gridZ === move.c2.gz);
    
    if (!cube1 || !cube2) {
        console.warn('Replay: could not find cubes for move', replayIndex, move);
        replayAutoPlaying = false;
        updateAutoPlayButton();
        return;
    }
    
    state.replayAnimating = true;
    savedGameSpeed = state.gameSpeed;
    state.gameSpeed = savedGameSpeed / playbackCoefficient;
    
    // Restore PRNG state to match original game at this point
    if (replayData.rngStates && replayData.rngStates[replayIndex] !== undefined) {
        board.rng.setState(replayData.rngStates[replayIndex]);
    }
    
    // Highlight the cubes about to swap
    cube1.isSelected = true;
    cube2.isSelected = true;
    
    // Brief pause to show selection, then execute swap
    setTimeout(() => {
        cube1.isSelected = false;
        cube2.isSelected = false;
        turn.trySwap(cube1, cube2);
    }, 300 / playbackCoefficient);
}

function onReplayChainComplete() {
    state.replayAnimating = false;
    if (savedGameSpeed !== null) { state.gameSpeed = savedGameSpeed; savedGameSpeed = null; }
    replayIndex++;
    
    // Snap score to historical value
    if (replayData && replayData.scores[replayIndex] !== undefined) {
        state.score = replayData.scores[replayIndex];
        hud.setScore(state.score);
    }
    
    updateReplayDisplay();
    
    // Continue auto-play if active
    if (replayAutoPlaying && replayIndex < replayData.snapshots.length - 1) {
        setTimeout(replayAnimatedStep, Math.max(100, 500 / playbackCoefficient));
    } else if (replayAutoPlaying) {
        replayAutoPlaying = false;
        updateAutoPlayButton();
    }
}

function toggleAutoPlay() {
    if (!replayMode) return;
    replayAutoPlaying = !replayAutoPlaying;
    updateAutoPlayButton();
    if (replayAutoPlaying) replayAnimatedStep();
}

function updateAutoPlayButton() {
    const btn = document.getElementById('replay-auto');
    if (btn) btn.textContent = replayAutoPlaying ? '⏸' : '⏩';
}

function cyclePlaybackSpeed() {
    playbackSpeedIndex = (playbackSpeedIndex + 1) % playbackSpeeds.length;
    playbackCoefficient = playbackSpeeds[playbackSpeedIndex];
    document.getElementById('replay-speed').textContent = `${playbackCoefficient}×`;
}

// ============================================
// REPLAY IMPORT / EXPORT (Phase 4)
// ============================================
function exportReplay() {
    const data = replayMode ? replayData : moveLog;
    if (!data || data.snapshots.length < 2) {
        console.log('No replay data to export');
        return;
    }
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `boxedin-replay-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function importReplay() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = evt => {
            try {
                const data = JSON.parse(evt.target.result);
                if (!data.snapshots || !data.moves || data.snapshots.length < 2) {
                    console.warn('Invalid replay file');
                    return;
                }
                // Exit current replay if active
                if (replayMode) exitReplayMode();
                
                // Save live state and enter replay with imported data
                liveStateSnapshot = board.snapshot();
                liveScore = state.score;
                
                replayMode = true;
                replayData = data;
                replayIndex = 0;
                
                board.restoreSnapshot(replayData.snapshots[0]);
                
                const slider = document.getElementById('replay-slider');
                slider.min = 0;
                slider.max = replayData.snapshots.length - 1;
                slider.value = 0;
                
                document.getElementById('replay-bar').classList.add('active');
                updateReplayDisplay();
            } catch (err) {
                console.warn('Failed to parse replay file:', err);
            }
        };
        reader.readAsText(file);
    };
    input.click();
}

// Utility Functions






function initBoard() {
    // Re-seed PRNG for deterministic replay
    gameSeed = Date.now();
    board.reset(gameSeed);

    // Record initial board state for replay
    initMoveLog();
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

// Replay log (moves to game/replay.js in 1.11)
events.on(EVENTS.SWAP, ({ c1, c2, interacted, replaying }) => {
    // Record move for replay (before positions swap)
    if (interacted && !replaying) recordMove(c1, c2);
});
events.on(EVENTS.CHAIN_END, ({ interacted, replaying }) => {
    // Record board state for replay
    if (interacted && !replaying) { recordSnapshot(); saveMoveLog(); }
    // Notify animated replay that chain is done
    if (replaying) onReplayChainComplete();
});

// Stats and Collection (after the sound and HUD listeners above; see persistence/track-progress.js)
trackProgress(events, goalsManager);


// ============================================
// UI (ui/)
// ============================================
const picker = new Picker(camera, cubeRenderer);
connectInput({
    canvas: renderer.domElement, picker, state, turn, sound: soundManager,
    isBlocked: () => isOverlayOpen() || replayMode,
});

/** @type {import('./ui/panels/context.js').UiContext} */
const ui = {
    state, sound: soundManager, settings: settingsManager, colors: colorManager, progress: goalsManager,
    effects: flairSettings, gameSettings, allColorKeys, cubeRenderer, starfield, hud,
    resetBoard: initBoard, enterReplayMode,
};
setupSettingsPanel(ui);
const collection = setupCollectionPanel(ui);
setupColorsPanel(ui);
setupEffectsPanel(ui);
setupSoundsPanel(ui);
setupResetDialog(ui, collection);

const debug = new DebugBar(document.getElementById('debug-bar'), picker);
debug.connect();
connectKeyboard({
    debug,
    replay: {
        isActive: () => replayMode,
        toggle: () => { if (replayMode) exitReplayMode(); else enterReplayMode(); },
        stepBack: () => { replayAutoPlaying = false; updateAutoPlayButton(); replayStep(-1); },
        stepForward: () => { if (!state.replayAnimating) replayAnimatedStep(); },
        toStart: () => { replayAutoPlaying = false; updateAutoPlayButton(); replayJump(0); },
        toEnd: () => { replayAutoPlaying = false; updateAutoPlayButton(); replayJump(replayData.snapshots.length - 1); },
        toggleAutoPlay,
        exit: exitReplayMode,
    },
});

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

// Replay bar controls
document.getElementById('replay-start').onclick = () => { if (replayMode) { replayAutoPlaying = false; updateAutoPlayButton(); replayJump(0); } };
document.getElementById('replay-back').onclick = () => { if (replayMode) { replayAutoPlaying = false; updateAutoPlayButton(); replayStep(-1); } };
document.getElementById('replay-fwd').onclick = () => { if (replayMode && !state.replayAnimating) replayAnimatedStep(); };
document.getElementById('replay-auto').onclick = () => { if (replayMode) toggleAutoPlay(); };
document.getElementById('replay-end').onclick = () => { if (replayMode) { replayAutoPlaying = false; updateAutoPlayButton(); replayJump(replayData.snapshots.length - 1); } };
document.getElementById('replay-speed').onclick = () => cyclePlaybackSpeed();
document.getElementById('replay-play-from').onclick = () => { if (replayMode) playFromHere(); };
document.getElementById('replay-export').onclick = () => exportReplay();
document.getElementById('replay-import').onclick = () => importReplay();
document.getElementById('replay-exit').onclick = () => { replayAutoPlaying = false; exitReplayMode(); };
document.getElementById('replay-slider').addEventListener('input', e => {
    if (replayMode) { replayAutoPlaying = false; updateAutoPlayButton(); replayJump(parseInt(e.target.value)); }
});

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
