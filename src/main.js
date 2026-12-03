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
import { createEnhancedStarfield } from './render/starfield.js';
import { InstancedCubeRenderer } from './render/cube-renderer.js';
import { CubeAnimator } from './render/cube-animation.js';
import { startRenderLoop } from './render/loop.js';
import { isOverlayOpen } from './ui/dom.js';
import { Hud, connectHud } from './ui/hud.js';
import { BonusPopups, connectBonuses } from './ui/bonus.js';
import { ShapeToast } from './ui/toast.js';
import { RecordCelebration } from './ui/records.js';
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
import { setupHowToPlay } from './ui/panels/how-to-play.js';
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
const celebration = new RecordCelebration({ effects, sound });
progress.onRecord = records => celebration.show(records);

// ---- three.js stage (created in the original's order, so the scene's children keep theirs) ----
const { scene, camera, renderer } = createStage({
    width: window.innerWidth, height: window.innerHeight, pixelRatio: window.devicePixelRatio,
});
document.body.appendChild(renderer.domElement);
const starfield = createEnhancedStarfield();
scene.add(starfield);
const particles = new ParticlePool(scene, 800, { effects });
keepCameraFitted(renderer, camera);

// ---- Board, colors, rules, cubes ----
// The board reads the rules live (they change from the Settings panel).
const board = new Board({
    get colorKeys() { return rules.activeColorKeys; },
    get minMatchSize() { return rules.minMatchSize; },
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
});

// ---- Apply saved state ----
state.score = progress.data.stats.lifetimeScore || 0; // the lifetime score
const hud = new Hud({ state, effects, progress });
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

// ---- Input and panels ----
const picker = new Picker(camera, cubeRenderer);
connectInput({
    canvas: renderer.domElement, picker, state, turn, sound,
    isBlocked: () => isOverlayOpen() || replay.active,
});

/** @type {import('./ui/panels/context.js').UiContext} */
const ui = {
    state, sound, settings, colors, progress, families, effects, gameSettings: rules, allColorKeys, cubeRenderer, starfield, hud,
    resetBoard: newGame, enterReplayMode: () => replay.enter(),
};
setupSettingsPanel(ui);
const collection = setupCollectionPanel(ui);
setupColorsPanel(ui);
setupEffectsPanel(ui);
setupSoundsPanel(ui);
setupResetDialog(ui, collection);
setupHowToPlay(ui); // opens at once on a first visit

const debug = new DebugBar(document.getElementById('debug-bar'), picker);
debug.connect();
connectKeyboard({ debug, replay });
connectReplayBar(events, replay);

// ---- Go ----
startRenderLoop({
    cubes: () => board.cubes, animator: new CubeAnimator(effects), cubeRenderer, particles, starfield,
    renderer, scene, camera,
});
turn.resolveAtLoad();

if (import.meta.env.DEV) installTestHook({ board, state, turn, progress, families, camera, rules });
