import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { COLOR_KEYS } from '../../src/config.js';
import { canSwapMoore } from '../../src/core/adjacency.js';
import { Board } from '../../src/core/board.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Emitter, EVENTS } from '../../src/game/events.js';
import { GameState } from '../../src/game/game-state.js';
import { Turn } from '../../src/game/turn.js';
import { PLAYBACK_SPEEDS, Replay } from '../../src/game/replay.js';
import { Progress } from '../../src/persistence/progress.js';
import { saveReplayLog } from '../../src/persistence/replay-log.js';
import { STORAGE_KEYS } from '../../src/persistence/storage.js';
import { Hud, connectReplayScore } from '../../src/ui/hud.js';
import { connectKeyboard } from '../../src/ui/keyboard.js';
import { connectReplayBar } from '../../src/ui/replay-bar.js';
import { manualClock } from './manual-clock.js';
import { TURN_FUNCTIONS, cubeRef, originalTurnScope } from './original-game.js';
import { loadOriginalConst, loadOriginalFunctions, memoryStorage, originalSource } from './original-source.js';

const REPLAY_FUNCTIONS = ['initMoveLog', 'recordMove', 'recordSnapshot', 'saveMoveLog', 'enterReplayMode',
  'exitReplayMode', 'playFromHere', 'replayJump', 'replayStep', 'highlightMove', 'updateReplayDisplay',
  'replayAnimatedStep', 'onReplayChainComplete', 'toggleAutoPlay', 'updateAutoPlayButton', 'cyclePlaybackSpeed',
  'exportReplay', 'importReplay'];
// The original's replay bar and keyboard wiring, run as-is against the stand-in document and window.
const ORIGINAL_HANDLERS = originalSource("document.getElementById('replay-start').onclick", '});')
  + originalSource("window.addEventListener('keydown'", '});');
const BAR_BUTTONS = ['replay-start', 'replay-back', 'replay-fwd', 'replay-auto', 'replay-end', 'replay-speed',
  'replay-play-from', 'replay-export', 'replay-import', 'replay-exit'];
const SHOWN = ['score', 'replay-bar', 'replay-slider', 'replay-label', 'replay-move-indicator', 'replay-auto', 'replay-speed'];
const KEYS = ['r', 'R', 'ArrowLeft', 'ArrowRight', 'Home', 'End', ' ', 'Escape'];

/**
 * A document with just what the replay code uses: persistent elements by id (text, classes,
 * slider min/max/value, click and input handlers) and created <a>/<input> elements, whose
 * clicks (a download, opening a file picker) are logged.
 */
function fakeDocument(log) {
  const els = new Map();
  const doc = {
    lastPicker: null,
    getElementById(id) {
      if (!els.has(id)) {
        const classes = new Set(), listeners = {};
        const el = {
          textContent: '', style: {}, onclick: null, classes, listeners,
          classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
          addEventListener: (type, fn) => { listeners[type] = fn; },
          getAnimations: () => [],
        };
        el.querySelector = () => el;
        els.set(id, el);
      }
      return els.get(id);
    },
    createElement(tag) {
      const el = { tag };
      el.click = () => {
        if (tag === 'input') { doc.lastPicker = el; log('picker', el.type, el.accept); }
        else log('download', el.href, el.download);
      };
      return el;
    },
    view: () => SHOWN.map((id) => {
      const e = doc.getElementById(id);
      return [id, e.textContent, [...e.classes].sort().join(' '), e.min, e.max, e.value];
    }),
  };
  return doc;
}

class FakeBlob { constructor(parts, opts) { this.text = parts.join(''); this.type = opts.type; } }
class FakeFileReader { readAsText(file) { this.onload({ target: { result: file.content } }); } }
const consoleArg = (a) => (a instanceof Error ? `${a.name}: ${a.message}` : a);
const fakeConsole = (log) => ({
  log: (...a) => log('console.log', ...a.map(consoleArg)),
  warn: (...a) => log('console.warn', ...a.map(consoleArg)),
});
const fakeUrl = (log) => ({
  createObjectURL: (blob) => { log('blob', blob.type, blob.text); return 'blob:replay'; },
  revokeObjectURL: (url) => log('revoke', url),
});

function newBoard(cfg) {
  const board = new Board({ colorKeys: COLOR_KEYS.slice(0, cfg.colorCount), minMatchSize: cfg.minMatchSize });
  board.reset(cfg.seed);
  return board;
}

/** The original: its replay functions, turn flow and replay-bar/keyboard handlers, in one scope. */
function originalSide(cfg) {
  const entries = [], log = (...e) => entries.push(e);
  const board = newBoard(cfg), clock = manualClock(), doc = fakeDocument(log), storage = memoryStorage();
  let keydown = null;
  const scope = Object.assign(originalTurnScope({
    board, swapMode: cfg.swapMode, clock, log: () => {}, progress: new Progress(memoryStorage()), document: doc,
  }), {
    moveLog: { seed: cfg.seed, settings: {}, moves: [], snapshots: [], scores: [], rngStates: [], maxWindow: 25 },
    gameSeed: cfg.seed, colorCount: cfg.colorCount, minMatchSize: cfg.minMatchSize,
    replayMode: false, replayIndex: 0, replayData: null, liveStateSnapshot: null, liveScore: 0,
    replayAutoPlaying: false, playbackCoefficient: 1, savedGameSpeed: null,
    playbackSpeeds: loadOriginalConst('playbackSpeeds'), playbackSpeedIndex: 2, displayedScore: 0,
    snapshotBoard: () => board.snapshot(),
    restoreSnapshot: (snap) => board.restoreSnapshot(snap),
    get gameRng() { return board.rng; },
    localStorage: storage, console: fakeConsole(log), Blob: FakeBlob, URL: fakeUrl(log), FileReader: FakeFileReader,
    window: { addEventListener: (type, fn) => { if (type === 'keydown') keydown = fn; } },
    debug: { toggle: () => log('debug') },
  });
  const fns = loadOriginalFunctions([...TURN_FUNCTIONS, ...REPLAY_FUNCTIONS], scope, ORIGINAL_HANDLERS);
  scope.gameSpeed = cfg.gameSpeed;
  fns.initMoveLog();
  return {
    board, clock, doc, storage, entries, keydown, trySwap: (a, b) => fns.trySwap(a, b),
    setInteracted: (v) => { scope.hasUserInteracted = v; },
    observe: () => ({
      replay: [scope.replayMode, scope.replayIndex, scope.replayData && JSON.stringify(scope.replayData),
        scope.replayData === scope.moveLog, scope.liveStateSnapshot?.join(','), scope.liveScore,
        scope.replayAutoPlaying, scope.playbackCoefficient, scope.savedGameSpeed, scope.playbackSpeedIndex],
      log: JSON.stringify(scope.moveLog),
      game: [scope.score, scope.displayedScore, scope.gameSpeed, scope.replayAnimating, scope.isProcessing,
        scope.hasUserInteracted],
    }),
  };
}

/** Ours: Replay + Turn, the replay bar, the keyboard and the HUD's replay score, on globals stubbed per side. */
function ourSide(cfg) {
  const entries = [], log = (...e) => entries.push(e);
  const board = newBoard(cfg), clock = manualClock(), doc = fakeDocument(log), storage = memoryStorage();
  let keydown = null;
  vi.stubGlobal('document', doc); // Hud writes the score through the global document
  vi.stubGlobal('window', { addEventListener: (type, fn) => { if (type === 'keydown') keydown = fn; } });
  vi.stubGlobal('Blob', FakeBlob);
  vi.stubGlobal('FileReader', FakeFileReader);
  const url = fakeUrl(log), con = fakeConsole(log);
  vi.spyOn(URL, 'createObjectURL').mockImplementation(url.createObjectURL);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(url.revokeObjectURL);
  vi.spyOn(console, 'log').mockImplementation(con.log);
  vi.spyOn(console, 'warn').mockImplementation(con.warn);

  const events = new Emitter();
  const state = new GameState(events);
  const turn = new Turn({ board, state, events, rules: { swapMode: cfg.swapMode }, schedule: clock.schedule });
  const replay = new Replay({
    board, state, events, swap: (a, b) => turn.trySwap(a, b), schedule: clock.schedule,
    save: (l) => saveReplayLog(l, storage),
  });
  // The HUD subscribes before the replay (as in legacy.js); its only effect the original's turn
  // flow shares here is the timer that clears the combo multiplier after a chain without combo.
  events.on(EVENTS.CHAIN_END, ({ comboLevel }) => {
    if (comboLevel <= 1) clock.schedule(() => {}, 750 * state.gameSpeed);
  });
  replay.connect();
  const hud = new Hud({ state, effects: { textPopups: true }, progress: new Progress(memoryStorage()) });
  connectReplayScore(events, hud);
  connectReplayBar(events, replay, { doc, schedule: clock.schedule });
  connectKeyboard({ debug: { toggle: () => log('debug') }, replay });
  state.gameSpeed = cfg.gameSpeed;
  replay.startLog(cfg.seed, { colorCount: cfg.colorCount, minMatchSize: cfg.minMatchSize, swapMode: cfg.swapMode });
  return {
    board, clock, doc, storage, entries, keydown, replay, trySwap: (a, b) => turn.trySwap(a, b),
    setInteracted: (v) => { state.hasUserInteracted = v; },
    observe: () => ({
      replay: [replay.active, replay.index, replay.data && JSON.stringify(replay.data),
        replay.data === replay.log, replay.liveSnapshot?.join(','), replay.liveScore,
        replay.autoPlaying, replay.coefficient, replay.savedGameSpeed, replay.speedIndex],
      log: JSON.stringify(replay.log),
      game: [state.score, hud.displayedScore, state.gameSpeed, state.replayAnimating, state.isProcessing,
        state.hasUserInteracted],
    }),
  };
}

/** Everything a player or a saved file could see. */
function observe(s) {
  return {
    ...s.observe(),
    board: s.board.snapshot().join(','), rng: s.board.rng.getState(),
    pulsing: s.board.cubes.filter((c) => c.isSelected).map(cubeRef),
    dom: s.doc.view(), saved: s.storage.getItem(STORAGE_KEYS.replay),
    timers: s.clock.pending, now: s.clock.now, entries: s.entries.splice(0),
  };
}

// The export file name carries Date.now(); both sides read the same fixed clock.
beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(1_733_140_800_000); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/**
 * Run `fn` as the browser runs an event handler or timer: an exception is reported (here,
 * logged as an entry, so both sides must throw the same) and the state it left stays.
 */
function guarded(s, fn) {
  try { return fn(); } catch (e) { s.entries.push(['error', `${e.name}: ${e.message}`]); return true; }
}

/** Do `action` on both sides, compare, then fire up to `timers` timers in lockstep, comparing after each. */
function both(orig, ours, action, label, timers = Infinity) {
  guarded(orig, () => action(orig)); guarded(ours, () => action(ours));
  expect(observe(ours), label).toEqual(observe(orig));
  for (let t = 0; t < timers; t++) {
    const a = guarded(orig, () => orig.clock.step()), b = guarded(ours, () => ours.clock.step());
    expect(b, `${label}: timer ${t} fired on one side only`).toBe(a);
    if (!a) break;
    expect(observe(ours), `${label}, after timer ${t}`).toEqual(observe(orig));
  }
}

const key = (k, tagName = 'CANVAS') => ({ key: k, target: { tagName }, preventDefault() {} });
const file = (content) => ({ files: content === undefined ? [] : [{ content }] });

/**
 * A random session on both sides: live moves (only outside replay, as input is blocked there),
 * every key, bar button and slider position, exports and imports (the live log, a log from
 * another game, bad files), with timers fired all at once or a few at a time.
 */
function playRandom(cfg, ops) {
  const orig = originalSide(cfg);
  const ours = ourSide(cfg);
  const rnd = mulberry32(cfg.seed ^ 0xbeef);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  // A replay file from another game: the original's log after a few moves, pretty-printed as exported.
  const other = originalSide({ ...cfg, seed: cfg.seed + 1 });
  other.setInteracted(true);
  for (let i = 0; i < 6; i++) {
    const live = other.board.cubes.filter((c) => !c.isDying && c.matchPhase === 0);
    const a = pick(live), b = pick(live.filter((c) => c !== a && canSwapMoore(a, c)));
    other.trySwap(a, b);
    other.clock.runAll();
  }
  const otherFile = JSON.stringify(JSON.parse(other.observe().log), null, 2);
  const counts = {};

  for (let i = 0; i < ops; i++) {
    const active = ours.replay.active;
    const roll = rnd();
    const timers = rnd() < 0.5 ? Infinity : Math.floor(rnd() * 4);
    let op, action;
    if (!active && roll < 0.45) {
      const live = ours.board.cubes.filter((c) => !c.isDying && c.matchPhase === 0);
      if (ours.clock.pending || !live.length) { op = 'settle'; action = () => {}; }
      else {
        const a = pick(live);
        const near = live.filter((c) => c !== a && canSwapMoore(a, c));
        const b = near.length ? pick(near) : pick(live.filter((c) => c !== a));
        const refs = [a, b].map((c) => ({ plane: c.plane, gx: c.gridX, gy: c.gridY, gz: c.gridZ }));
        op = `move ${JSON.stringify(refs)}`;
        counts.move = 1;
        action = (s) => { s.setInteracted(true); s.trySwap(...refs.map((r) => s.board.find(r))); };
      }
    } else if (roll < 0.65) {
      const k = pick(KEYS), tag = rnd() < 0.05 ? 'INPUT' : 'CANVAS';
      op = `key ${JSON.stringify(k)} in ${tag}`;
      counts[`key ${JSON.stringify(k)}`] = 1;
      action = (s) => s.keydown(key(k, tag));
    } else if (roll < 0.85) {
      // Play from here ends the replay, so it is tried more often while replaying.
      const id = active && rnd() < 0.1 ? 'replay-play-from' : pick(BAR_BUTTONS.filter((b) => b !== 'replay-import'));
      op = `click ${id}`;
      counts[`click ${id}`] = 1;
      action = (s) => s.doc.getElementById(id).onclick();
    } else if (roll < 0.92) {
      const v = Math.floor(rnd() * 30) - 2;
      op = `slider ${v}`;
      counts.slider = 1;
      action = (s) => s.doc.getElementById('replay-slider').listeners.input({ target: { value: String(v) } });
    } else {
      const content = pick([otherFile, otherFile, JSON.stringify(JSON.parse(orig.observe().log), null, 2),
        'not json', 'null', '{}', '{"moves":[],"snapshots":[[]]}', undefined]);
      op = `import ${String(content).slice(0, 30)}`;
      counts.import = 1;
      action = (s) => {
        s.doc.getElementById('replay-import').onclick();
        s.doc.lastPicker.onchange({ target: file(content) });
      };
    }
    const wasInReplay = orig.observe().replay[0];
    both(orig, ours, action, `op ${i + 1}: ${op}`, timers);
    // States reached (read from the original after the op and its timers).
    const { replay: [mode, , , isLive, , , autoPlaying], game: [, , , animating] } = orig.observe();
    if (mode) counts['in replay'] = 1;
    if (mode && !isLive) counts['replaying an import'] = 1;
    if (autoPlaying) counts['auto-playing'] = 1;
    if (animating) counts['mid-animation'] = 1;
    if (op === 'click replay-play-from' && wasInReplay && !mode) counts['forked'] = 1;
  }
  return counts;
}

describe('replay: differential against the original', () => {
  const configs = [
    { seed: 11, colorCount: 4, minMatchSize: 3, swapMode: 'moore', gameSpeed: 1 },
    { seed: 2024, colorCount: 5, minMatchSize: 3, swapMode: 'free', gameSpeed: 0.6 },
    { seed: 777, colorCount: 4, minMatchSize: 3, swapMode: 'neumann', gameSpeed: 0 },
    { seed: 31337, colorCount: 6, minMatchSize: 4, swapMode: 'moore', gameSpeed: 1.6 },
  ];
  for (const cfg of configs) {
    it(`matches the original over a random session (${JSON.stringify(cfg)})`, () => {
      const seen = playRandom(cfg, 400);
      // The session reached every kind of operation.
      for (const op of ['in replay', 'replaying an import', 'auto-playing', 'mid-animation', 'forked',
        'move', 'import', 'slider', ...KEYS.map((k) => `key ${JSON.stringify(k)}`),
        ...BAR_BUTTONS.filter((b) => b !== 'replay-import').map((b) => `click ${b}`)]) {
        expect(seen, op).toHaveProperty([op]);
      }
    });
  }
});

describe('replay: the rules in plain terms', () => {
  const cfg = { seed: 5, colorCount: 4, minMatchSize: 3, swapMode: 'moore', gameSpeed: 0 };
  /** Our side after `n` live moves, settled. */
  function played(n) {
    const s = ourSide(cfg);
    const rnd = mulberry32(99);
    s.setInteracted(true);
    for (let i = 0; i < n; i++) {
      const live = s.board.cubes.filter((c) => !c.isDying && c.matchPhase === 0);
      const a = live[Math.floor(rnd() * live.length)];
      const near = live.filter((c) => c !== a && canSwapMoore(a, c));
      s.trySwap(a, near[Math.floor(rnd() * near.length)]);
      s.clock.runAll();
    }
    return s;
  }

  it('logs each live move with the board, score and RNG state after it, and saves the log', () => {
    const s = played(3);
    const log = s.replay.log;
    expect(log.moves).toHaveLength(3);
    expect(log.snapshots).toHaveLength(4);
    expect(log.snapshots.at(-1)).toEqual(s.board.snapshot());
    expect(log.rngStates.at(-1)).toBe(s.board.rng.getState());
    expect(Object.keys(JSON.parse(s.storage.getItem(STORAGE_KEYS.replay))))
      .toEqual(['seed', 'settings', 'moves', 'snapshots', 'scores', 'rngStates', 'maxWindow']);
  });

  it('keeps only the last 25 moves', () => {
    const log = played(30).replay.log;
    expect(log.moves).toHaveLength(25);
    expect(log.snapshots).toHaveLength(26);
    expect(log.scores).toHaveLength(26);
  });

  it('animating a logged move reproduces the logged board exactly', () => {
    const s = played(5);
    const { replay } = s;
    replay.enter();
    replay.toStart();
    for (let i = 1; i <= 5; i++) {
      replay.stepForward();
      s.clock.runAll();
      expect(replay.index).toBe(i);
      expect(s.board.snapshot()).toEqual(replay.data.snapshots[i]);
      expect(s.board.rng.getState()).toBe(replay.data.rngStates[i]);
    }
    expect(replay.log.moves).toHaveLength(5); // replayed moves are not logged again
  });

  it('exit restores the live board and score; Play from here forks the log', () => {
    const s = played(4);
    const { replay } = s;
    const live = s.board.snapshot();
    replay.enter();
    replay.seek(1);
    replay.close();
    expect(s.board.snapshot()).toEqual(live);
    replay.enter();
    replay.seek(2);
    const fork = replay.data.snapshots[2];
    replay.playFromHereButton();
    expect(replay.active).toBe(false);
    expect(s.board.snapshot()).toEqual(fork);
    expect(replay.log.moves).toHaveLength(2);
    expect(replay.log.snapshots).toHaveLength(3);
  });

  it('cycles the playback speed through 0.25× to 8× and back', () => {
    const { replay, doc } = played(0);
    const seen = PLAYBACK_SPEEDS.map(() => { replay.cycleSpeed(); return doc.getElementById('replay-speed').textContent; });
    expect(seen).toEqual(['2×', '4×', '8×', '0.25×', '0.5×', '1×']);
  });

  it('needs two board states to replay', () => {
    const s = played(0);
    s.replay.enter();
    expect(s.replay.active).toBe(false);
    expect(s.entries).toContainEqual(['console.log', 'Not enough moves to replay']);
  });

  it('emits REPLAY_SCORE as live only when the score is adopted', () => {
    const s = played(3);
    const scores = [];
    s.replay.events.on(EVENTS.REPLAY_SCORE, (e) => scores.push(e.live));
    s.replay.enter();
    s.replay.toStart();   // historical score: shown only
    s.replay.exit();      // live score again
    expect(scores).toEqual([false, true]);
  });
});
