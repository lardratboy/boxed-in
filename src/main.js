// Entry point: creates every instance and wires them together. This is the only module
// that does; everything it creates lives in core/, game/, persistence/, audio/, render/
// and ui/. The order of construction and of event subscriptions matters (noted below).
import { SPEED_MAP } from './config.js';
import { Board } from './core/board.js';
import { Emitter } from './game/events.js';
import { GameState } from './game/game-state.js';
import { Turn } from './game/turn.js';
import { Replay } from './game/replay.js';
import { startNewGame } from './game/new-game.js';
import { saveReplayLog } from './persistence/replay-log.js';
import { Progress } from './persistence/progress.js';
import { FamilyCollection } from './persistence/families.js';
import { SettingsManager, loadEffects, loadGameSettings } from './persistence/settings.js';
import { ColorManager } from './persistence/colors.js';
import { trackProgress } from './persistence/track-progress.js';
import { RetroSoundManager } from './audio/sound-manager.js';
import { connectSounds } from './audio/game-sounds.js';
import { createStage, keepCameraFitted } from './render/scene.js';
import { ParticlePool, connectParticles } from './render/particles.js';
import { createEnhancedStarfield, recolorStarfield } from './render/starfield.js';
import { InstancedCubeRenderer } from './render/cube-renderer.js';
import { CubeAnimator } from './render/cube-animation.js';
import { startRenderLoop } from './render/loop.js';
import { isOverlayOpen } from './ui/dom.js';
import { Hud, connectHud } from './ui/hud.js';
import { BonusPopups, connectBonuses } from './ui/bonus.js';
import { connectReducedMotion } from './ui/motion.js';
import { SHUFFLE_TOAST, ShapeToast } from './ui/toast.js';
import { RecordCelebration } from './ui/records.js';
import { LevelDisplay, levelUpToast } from './ui/level.js';
import { activeReward } from './core/rewards.js';
import { EVENTS } from './game/events.js';
import { Picker, connectInput } from './ui/input.js';
import { closeTopPanel } from './ui/escape.js';
import { connectKeyboard } from './ui/keyboard.js';
import { connectScrollFade } from './ui/scroll-fade.js';
import { connectReplayBar } from './ui/replay-bar.js';
import { DebugBar } from './ui/debug.js';
import { setupSettingsPanel } from './ui/panels/settings.js';
import { setupCollectionPanel } from './ui/panels/collection.js';
import { setupColorsPanel } from './ui/panels/colors.js';
import { setupEffectsPanel } from './ui/panels/effects.js';
import { setupSoundsPanel } from './ui/panels/sounds.js';
import { setupResetDialog } from './ui/panels/reset.js';
import { setupHowToPlay } from './ui/panels/how-to-play.js';
import { setupRewardsPanel, STYLE_SETTINGS } from './ui/panels/rewards.js';
import { installTestHook } from './dev/test-hook.js';

// ---- Sound, game state, progress, settings ----
const sound = new RetroSoundManager();
const events = new Emitter();
const state = new GameState(events);

const progress = new Progress();
const toast = new ShapeToast({ awards: progress.awards, sound });
progress.onDiscover = key => toast.queueAward(key);

const settings = new SettingsManager();
// Read live by the render modules created next, and changed by the Effects panel.
const effects = loadEffects(settings);
// Reduce Motion (2.11): sets effects.motionReduced from the choice and the system's, before anything draws.
const motion = connectReducedMotion({ effects });
const celebration = new RecordCelebration({ effects, sound });
progress.onRecord = records => celebration.show(records);
// The level's rewards in use (Classic while the chosen one is locked; palettes live in the colors).
const look = (kind) => activeReward(kind, settings.get(STYLE_SETTINGS[kind]), progress.data.stats.level);

// ---- three.js stage (created in the original's order, so the scene's children keep theirs) ----
const { scene, camera, renderer } = createStage({
    width: window.innerWidth, height: window.innerHeight, pixelRatio: window.devicePixelRatio,
});
document.body.appendChild(renderer.domElement);
const starfield = createEnhancedStarfield({ tints: look('stars').stars });
scene.add(starfield);
const particles = new ParticlePool(scene, 800, { effects });
keepCameraFitted(renderer, camera);

// ---- Board, colors, rules, cubes ----
// The board reads the rules live (they change from the Settings panel).
const board = new Board({
    get colorKeys() { return rules.activeColorKeys; },
    get minMatchSize() { return rules.minMatchSize; },
    get swapMode() { return rules.swapMode; },
});
const colors = new ColorManager();
const allColorKeys = Object.keys(colors.getColorMap());
const rules = loadGameSettings(settings, allColorKeys);
// Shape families: a 0.9 save's named shapes seed them the first time. Saved soon after a find,
// and at once when the page is hidden or closed.
const families = new FamilyCollection({ colorsInPlay: () => rules.activeColorKeys, shapes09: progress.data.shapes });
families.onFind = find => toast.queueFind(find);
window.addEventListener('pagehide', () => families.flush());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') families.flush(); });
const cubeRenderer = new InstancedCubeRenderer(scene, {
    colorKeys: () => rules.activeColorKeys,
    getColor: key => colors.getColor(key),
    effects,
    cubeStyle: () => look('cubes').id,
});
const applyLook = () => {
    cubeRenderer.updateTextures(rules.usingNumbers);
    recolorStarfield(starfield, look('stars').stars);
};

// ---- Apply saved state ----
state.score = progress.data.stats.lifetimeScore || 0; // the lifetime score
const hud = new Hud({ state, effects, progress });
const levelDisplay = new LevelDisplay({ progress });
levelDisplay.render();
// A level-up's toast goes before the shape toasts already waiting.
progress.onLevelUp = rise => { levelDisplay.levelUp(); toast.queue(levelUpToast(rise), { next: true }); };
state.gameSpeed = SPEED_MAP[effects.gameSpeed] || 1.0;
starfield.visible = effects.starfield;
sound.loadSettings(key => settings.get(key));
cubeRenderer.updateTextures(rules.usingNumbers);

// ---- New game, turn flow, replay ----
// The replay plays logged moves through the turn flow; a new game cancels the turn in progress.
const turn = new Turn({ board, state, events, rules });
const replay = new Replay({
    board, state, events, swap: (a, b) => turn.trySwap(a, b), cancelTurn: () => turn.cancel(), save: saveReplayLog,
});
const newGame = () => startNewGame({ board, replay, rules, turn });
newGame();
hud.renderScore(state.score);

// ---- Turn events -> sound, particles, HUD, popups, replay log, progress ----
// Subscription order is behavior: sounds before progress (the discovery jingle follows the
// match sound), and the HUD before progress (it reads the best combo before it is updated).
connectSounds(events, sound);
connectParticles(events, particles, cubeRenderer);
connectHud(events, hud);
connectBonuses(events, new BonusPopups({ state, effects }));
replay.connect();
trackProgress(events, progress, families);
// After progress tracking, which banks the move's points: the HUD's level bar follows the saved score.
events.on(EVENTS.CHAIN_END, () => levelDisplay.render());
events.on(EVENTS.CHAIN_CANCEL, () => levelDisplay.render());
// A stuck board says so before it reshuffles (2.15), cutting in ahead of any toast on screen.
events.on(EVENTS.SHUFFLE, () => toast.queue(SHUFFLE_TOAST, { now: true }));

// ---- Input and panels ----
const picker = new Picker(camera, cubeRenderer);
connectInput({
    canvas: renderer.domElement, picker, state, turn, sound,
    isBlocked: () => isOverlayOpen() || replay.active,
});

/** @type {import('./ui/panels/context.js').UiContext} */
const ui = {
    state, sound, settings, colors, progress, families, effects, gameSettings: rules, allColorKeys, cubeRenderer, starfield, hud,
    levelDisplay, applyLook, motion, resetBoard: newGame, enterReplayMode: () => replay.enter(),
};
setupSettingsPanel(ui);
const collection = setupCollectionPanel(ui);
setupColorsPanel(ui);
setupEffectsPanel(ui);
setupSoundsPanel(ui);
setupResetDialog(ui, collection);
setupRewardsPanel(ui);
setupHowToPlay(ui); // opens at once on a first visit

const debug = new DebugBar(document.getElementById('debug-bar'), picker);
debug.connect();
connectKeyboard({ debug, replay, closePanel: closeTopPanel });
connectScrollFade();
connectReplayBar(events, replay);

// ---- Go ----
startRenderLoop({
    cubes: () => board.cubes, animator: new CubeAnimator(effects), cubeRenderer, particles, starfield,
    renderer, scene, camera, effects,
});
turn.resolveAtLoad();

if (import.meta.env.DEV) installTestHook({ board, state, turn, progress, families, camera, rules, cubeRenderer, starfield, effects, particles });
