import { describe, it, expect } from 'vitest';
import { COLOR_KEYS, GRID_SIZE, SCORE, SELECTED_SCALE, TIMING } from '../../src/config.js';
import { canSwapMoore, canSwapVonNeumann } from '../../src/core/adjacency.js';
import { connectSounds } from '../../src/audio/game-sounds.js';
import { Board } from '../../src/core/board.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Emitter, EVENTS } from '../../src/game/events.js';
import { GameState } from '../../src/game/game-state.js';
import { Turn } from '../../src/game/turn.js';
import { Replay } from '../../src/game/replay.js';
import { startNewGame } from '../../src/game/new-game.js';
import { DEFAULT_COLOR_MAP } from '../../src/persistence/colors.js';
import { Progress } from '../../src/persistence/progress.js';
import { trackProgress } from '../../src/persistence/track-progress.js';
import { manualClock } from './manual-clock.js';
import { loadOriginalFunctions, memoryStorage } from './original-source.js';
import { TURN_FUNCTIONS, TURN_PATCHES, originalTurnScope } from './original-game.js';

const ref = (c) => `${c.plane}:${c.gridX},${c.gridY},${c.gridZ}:${c.colorKey}`;
const refOrNull = (c) => (c ? ref(c) : null);
const v3 = (v) => [v.x, v.y, v.z];

/** Progress on in-memory storage that logs every call the turn flow makes. */
class LoggedProgress extends Progress {
  constructor(log) { super(memoryStorage()); this.log = log; }
}
for (const m of ['recordMatch', 'recordBoxedIn', 'recordTripleThreat', 'recordSmartMove',
  'recordLineClears', 'recordPanelClear', 'updateMaxCombo', 'save']) {
  LoggedProgress.prototype[m] = function (...args) {
    this.log('progress', m, ...args.map((a) => (Array.isArray(a) ? a.map(ref) : a)));
    return Progress.prototype[m].apply(this, args);
  };
}

/**
 * The original's turn flow, straight from original/boxed-in.html, with its globals in a
 * scope object (tests/unit/original-game.js), and its replay calls logged.
 */
function originalGame({ board, swapMode, clock, log, progress }) {
  const scope = Object.assign(originalTurnScope({ board, swapMode, clock, log, progress }), {
    recordMove: (a, b) => log('replay', 'recordMove', ref(a), ref(b)),
    recordSnapshot: () => log('replay', 'recordSnapshot', scope.score),
    saveMoveLog: () => log('replay', 'saveMoveLog'),
    onReplayChainComplete: () => log('replay', 'chainComplete'),
  });
  const fns = loadOriginalFunctions(TURN_FUNCTIONS, scope, '', TURN_PATCHES);
  return {
    vars: scope,
    select: (c) => fns.selectCubeLogic(c),
    trySwap: (a, b) => fns.trySwap(a, b),
    processMatches: () => fns.processMatches(),
  };
}

const BONUS_TEXT = {
  boxedIn: (b) => [`BOXED IN! +${b.points}`, 'boxed-in'],
  tripleThreat: (b) => [`TRIPLE THREAT! +${b.points}`, 'triple-threat'],
  smartMove: (b) => [`SMART MOVE! +${b.points}`, 'smart-move'],
  lineClear: (b) => [b.count > 1 ? `${b.count}x LINE CLEAR! +${b.points}` : `LINE CLEAR! +${b.points}`, 'line-clear'],
  panelClear: () => ['PANEL CLEAR! 💎', 'panel-clear'],
};

/**
 * Ours: the real Turn, sounds (audio/game-sounds.js, on a logging synth) and progress
 * tracking, plus listeners that do what the HUD, popup and replay modules do, logging.
 */
function ourGame({ board, swapMode, clock, log, progress }) {
  const events = new Emitter();
  const state = new GameState(events);
  const turn = new Turn({ board, state, events, rules: { swapMode }, schedule: clock.schedule });
  connectSounds(events, new Proxy({}, { get: (_, name) => (...args) => log('sound', name, ...args) }));
  events.on(EVENTS.SWAP, ({ c1, c2, interacted, replaying }) => {
    if (interacted && !replaying) log('replay', 'recordMove', ref(c1), ref(c2));
  });
  events.on(EVENTS.ROUND, ({ comboLevel, cubesCleared, comboCubesTotal, interacted }) => {
    if (interacted) log('hud', 'blocks', cubesCleared, comboCubesTotal);
    if (comboLevel > 1) log('hud', 'throb', comboLevel);
  });
  events.on(EVENTS.CUBE_POP, ({ cube }) => {
    log('fx', 'explode', v3(cube.position), DEFAULT_COLOR_MAP[cube.colorKey]);
  });
  events.on(EVENTS.SCORE, ({ score }) => log('score', score));
  events.on(EVENTS.BONUS, (b) => log('bonus', ...BONUS_TEXT[b.type](b)));
  events.on(EVENTS.CHAIN_END, ({ comboLevel, cubesCleared, points, interacted, replaying }) => {
    const bestCombo = progress.data.stats.maxCombo;
    const hitRecord = bestCombo >= 3 && comboLevel >= bestCombo;
    const newRecord = bestCombo >= 3 && comboLevel > bestCombo;
    const nearRecord = bestCombo >= 3 && comboLevel >= Math.ceil(bestCombo * 0.35) && !hitRecord;
    if (cubesCleared > 0 && interacted && !replaying) log('hud', 'flash', cubesCleared, comboLevel, points);
    log('hud', 'fade');
    if (interacted && !replaying) { log('replay', 'recordSnapshot', state.score); log('replay', 'saveMoveLog'); }
    if (comboLevel > 1) log('hud', 'resetCombo', hitRecord ? 2500 : nearRecord ? 1500 : 750, newRecord);
    else clock.schedule(() => {}, 750 * state.gameSpeed); // the HUD clears the multiplier on a timer
    if (replaying) log('replay', 'chainComplete');
  });
  trackProgress(events, progress);
  return {
    vars: state,
    select: (c) => state.select(c),
    trySwap: (a, b) => turn.trySwap(a, b),
    processMatches: () => turn.processMatches(),
  };
}

function side(make, { seed, colorCount, minMatchSize, swapMode, board: snapshot }) {
  const entries = [];
  const log = (...e) => entries.push(e);
  const board = new Board({ colorKeys: COLOR_KEYS.slice(0, colorCount), minMatchSize });
  board.reset(seed);
  if (snapshot) board.restoreSnapshot(snapshot);
  const clock = manualClock();
  const progress = new LoggedProgress(log);
  return { board, clock, progress, entries, ...make({ board, swapMode, clock, log, progress }) };
}

/** Everything observable, for comparing the two sides. */
function observe(s) {
  const v = s.vars;
  return {
    score: v.score, comboLevel: v.comboLevel, comboCubesTotal: v.comboCubesTotal,
    isProcessing: v.isProcessing, selected: refOrNull(v.selectedCube),
    lastSwapped: [refOrNull(v.lastSwappedCubes.cube1), refOrNull(v.lastSwappedCubes.cube2)],
    rng: s.board.rng.getState(), timers: s.clock.pending, now: s.clock.now,
    cubes: s.board.cubes.map((c) => [ref(c), c.matchPhase, c.isDying, c.isSelected, c.scale, ...v3(c.position), ...v3(c.targetPos)]),
  };
}
const byCategory = (entries) => {
  const out = {};
  for (const [cat, ...rest] of entries) (out[cat] ??= []).push(rest);
  return out;
};
/**
 * Award counts and stats, apart from the personal records added in 2.7 (bestMovePoints,
 * bestMoveCubes) and the level (2.8): the original's turn flow does not keep them
 * (tests/unit/records.test.js and levels.test.js do).
 */
const progressData = (p) => {
  const { bestMovePoints, bestMoveCubes, level, ...stats } = p.data.stats;
  return { shapes: Object.fromEntries(Object.entries(p.data.shapes).map(([k, v]) => [k, v.count])), stats };
};

/** Run `action` on both sides, then fire their timers in lockstep, comparing after each. */
function runBoth(orig, ours, action, label) {
  action(orig); action(ours);
  for (let t = 0; ; t++) {
    expect(observe(ours), `${label}, after timer ${t}`).toEqual(observe(orig));
    const a = orig.clock.step(), b = ours.clock.step();
    if (!a && !b) break;
  }
  expect(byCategory(ours.entries), label).toEqual(byCategory(orig.entries));
  expect(progressData(ours.progress), label).toEqual(progressData(orig.progress));
}

/**
 * Play the same random moves on both sides. Moves mix neighbors (likely matches) with any
 * two cubes (often illegal in 4- and 8-neighbor modes), sometimes select first, and vary
 * the flags that gate scoring: before the first click, and during replay.
 */
function playRandom(cfg, moves) {
  const orig = side(originalGame, cfg), ours = side(ourGame, cfg);
  for (const s of [orig, ours]) s.vars.gameSpeed = cfg.gameSpeed;
  const rnd = mulberry32(cfg.seed ^ 0x5eed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  for (let i = 0; i < moves; i++) {
    const interacted = rnd() < 0.85, replaying = rnd() < 0.1, preselect = rnd() < 0.4;
    const live = ours.board.cubes.filter((c) => !c.isDying && c.matchPhase === 0);
    const a = pick(live);
    const near = live.filter((c) => c !== a && canSwapMoore(a, c));
    const b = rnd() < 0.7 && near.length ? pick(near) : pick(live.filter((c) => c !== a));
    const at = (c) => ({ plane: c.plane, gx: c.gridX, gy: c.gridY, gz: c.gridZ });
    const move = [at(a), at(b)];
    runBoth(orig, ours, (s) => {
      s.vars.hasUserInteracted = interacted;
      s.vars.replayAnimating = replaying;
      const [c1, c2] = move.map((r) => s.board.find(r));
      if (preselect) s.select(c1);
      s.trySwap(c1, c2);
    }, `move ${i + 1} ${JSON.stringify({ move, interacted, replaying, preselect })}`);
  }
  return ours.entries;
}

describe('turn flow matches the original (differential)', () => {
  const configs = [
    { colorCount: 5, minMatchSize: 3, swapMode: 'neumann', gameSpeed: 1 },
    { colorCount: 6, minMatchSize: 4, swapMode: 'moore', gameSpeed: 0.6 },
    { colorCount: 8, minMatchSize: 3, swapMode: 'free', gameSpeed: 1.6 },
    { colorCount: 5, minMatchSize: 5, swapMode: 'free', gameSpeed: 0 },
    { colorCount: 6, minMatchSize: 3, swapMode: 'moore', gameSpeed: 1 },
  ];
  const seen = new Set();
  for (const seed of [11, 22, 33]) {
    for (const cfg of configs) {
      const id = `seed ${seed}, ${cfg.colorCount} colors, match ${cfg.minMatchSize}, ${cfg.swapMode}, speed ${cfg.gameSpeed}`;
      it(id, () => {
        for (const [cat, ...rest] of playRandom({ seed, ...cfg }, 30)) if (cat === 'bonus') seen.add(rest[1]);
      });
    }
  }
  it('random play covered the common bonuses', () => {
    for (const type of ['triple-threat', 'smart-move', 'line-clear']) expect(seen).toContain(type);
  });

  // Crafted boards for the bonuses random play rarely reaches.
  const noMatchBoard = () => ['left', 'right', 'floor'].flatMap((_, f) =>
    Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => COLOR_KEYS[(Math.floor(i / GRID_SIZE) + 2 * (i % GRID_SIZE) + f) % 5]));

  function resolveCrafted(snapshot, interacted) {
    const cfg = { seed: 7, colorCount: 8, minMatchSize: 3, swapMode: 'neumann', board: snapshot };
    const orig = side(originalGame, cfg), ours = side(ourGame, cfg);
    runBoth(orig, ours, (s) => { s.vars.hasUserInteracted = interacted; s.processMatches(); }, 'crafted');
    return ours.entries.filter(([cat]) => cat === 'bonus').map((e) => e[2]);
  }

  it('Boxed In: the three corner cubes cleared together', () => {
    const snap = noMatchBoard();
    for (const i of [0, 25, 50]) snap[i] = 'cyan'; // left (0,0), right (0,0), floor (0,0)
    expect(resolveCrafted(snap, true)).toContain('boxed-in');
    expect(resolveCrafted(snap, false)).not.toContain('boxed-in'); // nothing scores before the first click (2.5)
  });

  it('Panel Clear: a whole face cleared in one round', () => {
    const snap = noMatchBoard();
    for (let i = 0; i < 25; i++) snap[i] = 'cyan';
    expect(resolveCrafted(snap, true)).toEqual(expect.arrayContaining(['panel-clear', 'line-clear']));
    expect(resolveCrafted(snap, false)).not.toContain('panel-clear');
  });
});

describe('Turn', () => {
  function game({ swapMode = 'neumann', seed = 5 } = {}) {
    const board = new Board({ colorKeys: COLOR_KEYS.slice(0, 6), minMatchSize: 3 });
    board.reset(seed);
    const events = new Emitter();
    const state = new GameState(events);
    const clock = manualClock();
    const turn = new Turn({ board, state, events, rules: { swapMode }, schedule: clock.schedule });
    const log = [];
    for (const name of Object.values(EVENTS)) events.on(name, (p) => log.push(name));
    return { board, state, events, clock, turn, log };
  }
  const cell = (board, plane, gx, gy, gz) => board.find({ plane, gx, gy, gz });

  it('rejects a swap the swap mode forbids, without touching the board', () => {
    const { board, state, turn, clock, log } = game();
    const before = board.snapshot();
    const a = cell(board, 'left', -1, 0, 0), b = cell(board, 'left', -1, 2, 2);
    state.select(a);
    turn.trySwap(a, b);
    expect(log).toEqual([EVENTS.SELECT, EVENTS.SWAP_REJECTED]);
    expect(state.isProcessing).toBe(false);
    expect(state.selectedCube).toBeNull();
    expect(a.isSelected).toBe(false);
    expect(clock.pending).toBe(0);
    expect(board.snapshot()).toEqual(before);
  });

  it('lets replay swap any two cubes', () => {
    const { board, state, turn, clock, log } = game();
    state.replayAnimating = true;
    turn.trySwap(cell(board, 'left', -1, 0, 0), cell(board, 'floor', 4, -1, 4));
    clock.runAll();
    expect(log[0]).toBe(EVENTS.SWAP);
    expect(log.at(-1)).toBe(EVENTS.CHAIN_END);
  });

  it('runs a turn as swap, rounds and chain end, scaling every timer by gameSpeed', () => {
    const { board, state, turn, clock, log } = game();
    state.gameSpeed = 2;
    // Find a legal swap that makes a match.
    const live = board.cubes.filter((c) => c.matchPhase === 0);
    let found = null;
    for (const a of live) for (const b of live) {
      if (found || a === b || !canSwapVonNeumann(a, b)) continue;
      board.swap(a, b);
      if (board.findMatches().length) found = [a, b];
      board.swap(a, b);
    }
    turn.trySwap(...found);
    expect(state.isProcessing).toBe(true);
    clock.step();
    expect(clock.now).toBe(TIMING.swapToMatch * 2);
    expect(log).toContain(EVENTS.ROUND);
    clock.runAll();
    expect(state.isProcessing).toBe(false);
    expect(state.comboLevel).toBeGreaterThan(0);
    expect(log[0]).toBe(EVENTS.SWAP);
    expect(log.at(-1)).toBe(EVENTS.CHAIN_END);
    expect(log.filter((e) => e === EVENTS.ROUND)).toHaveLength(state.comboLevel);
  });

  /** A legal swap that makes a match (so a chain of rounds follows). */
  function matchingSwap(board) {
    const live = board.cubes.filter((c) => c.matchPhase === 0);
    for (const a of live) for (const b of live) {
      if (a === b || !canSwapVonNeumann(a, b)) continue;
      board.swap(a, b);
      const found = board.findMatches().length > 0;
      board.swap(a, b);
      if (found) return [a, b];
    }
    throw new Error('no matching swap');
  }
  const cubesView = (board) => board.cubes.map((c) => [ref(c), c.matchPhase, c.isDying, v3(c.targetPos)]);

  it('cancel abandons the chain at any point: its timers do nothing, and no chain score follows', () => {
    // How many timers the whole turn takes, from an uncancelled run.
    const full = game();
    full.turn.trySwap(...matchingSwap(full.board));
    let timers = 0;
    while (full.clock.step()) timers++;
    expect(timers).toBeGreaterThan(5);
    for (let at = 0; at < timers; at++) {
      const { board, state, turn, clock, log } = game();
      turn.trySwap(...matchingSwap(board));
      for (let t = 0; t < at; t++) clock.step();
      if (!state.isProcessing) break; // the chain already ended
      const payloads = [];
      turn.events.on(EVENTS.CHAIN_CANCEL, (p) => payloads.push(p));
      const comboLevel = state.comboLevel, score = state.score, cubes = cubesView(board);
      log.length = 0;
      expect(turn.cancel(), `cancel after ${at} timers`).toBe(true);
      clock.runAll();
      expect(log, `after ${at} timers`).toEqual([EVENTS.CHAIN_CANCEL]);
      expect(payloads[0]).toMatchObject({ comboLevel, score, interacted: false, replaying: false });
      expect(cubesView(board)).toEqual(cubes);
      expect([state.isProcessing, state.comboLevel, state.comboCubesTotal, state.score]).toEqual([false, 0, 0, score]);
    }
  });

  it('scores nothing before the first click: no bonus, no chain score (2.5)', () => {
    for (const interacted of [false, true]) {
      const { board, state, events, turn, clock } = game();
      // A board with no matches but the three corner cubes, which match each other (Boxed In).
      const snap = ['left', 'right', 'floor'].flatMap((_, f) =>
        Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => COLOR_KEYS[(Math.floor(i / GRID_SIZE) + 2 * (i % GRID_SIZE) + f) % 5]));
      for (const i of [0, 25, 50]) snap[i] = 'cyan';
      board.restoreSnapshot(snap);
      state.hasUserInteracted = interacted;
      const scored = [];
      let end = null;
      events.on(EVENTS.SCORE, (e) => scored.push(e.score));
      events.on(EVENTS.BONUS, (e) => scored.push(e.type));
      events.on(EVENTS.CHAIN_END, (e) => { end = e; });
      turn.resolveAtLoad();
      clock.runAll();
      expect(end.cubesCleared).toBeGreaterThanOrEqual(3);
      if (interacted) {
        expect(scored).toContain('boxedIn');
        expect(end.points).toBe(end.cubesCleared * end.comboLevel);
        expect(state.score).toBeGreaterThan(SCORE.boxedIn);
      } else {
        expect(scored).toEqual([]);
        expect([end.points, end.score, state.score]).toEqual([0, 0, 0]);
      }
    }
  });

  it('cancel with no turn under way emits nothing, but still stops the load-time check', () => {
    const { turn, clock, log } = game();
    turn.resolveAtLoad();
    expect(turn.cancel()).toBe(false);
    clock.runAll();
    expect(log).toEqual([]);
  });

  it('a new game during a chain deals a fresh board that no timer of the old turn touches', () => {
    const { board, state, events, turn, clock, log } = game();
    const replay = new Replay({ board, state, events, swap: () => {}, schedule: clock.schedule });
    replay.connect();
    state.hasUserInteracted = true;
    replay.startLog(1, {});
    turn.trySwap(...matchingSwap(board));
    clock.step(); clock.step();
    expect(state.isProcessing).toBe(true);
    startNewGame({ board, replay, turn, rules: { colorCount: 6, minMatchSize: 3, swapMode: 'neumann' }, now: () => 42 });
    const dealt = cubesView(board);
    log.length = 0;
    clock.runAll();
    expect(cubesView(board)).toEqual(dealt);
    expect(log).toEqual([]);
    expect(state.isProcessing).toBe(false);
    expect([replay.log.seed, replay.log.moves.length, replay.log.snapshots.length]).toEqual([42, 0, 1]);
  });

  it('progress keeps the score of a cancelled live chain (its bonuses), but not of a replayed one', () => {
    const events = new Emitter();
    const progress = new Progress(memoryStorage());
    trackProgress(events, progress);
    events.emit(EVENTS.CHAIN_CANCEL, { score: 900, interacted: true, replaying: true });
    expect(progress.data.stats.lifetimeScore).toBe(0);
    events.emit(EVENTS.CHAIN_CANCEL, { score: 900, interacted: true, replaying: false });
    expect(progress.data.stats.lifetimeScore).toBe(900);
    expect(JSON.parse(progress.storage.getItem('boxedIn_goals')).stats.lifetimeScore).toBe(900);
  });

  it('checks for matches once after load, unless a turn has started', () => {
    const { turn, clock, log, state } = game();
    turn.resolveAtLoad();
    clock.runAll();
    expect(clock.now).toBe(TIMING.initialResolve);
    expect(log).toEqual([EVENTS.CHAIN_END]);

    const g = game();
    g.turn.resolveAtLoad();
    g.state.isProcessing = true;
    g.clock.runAll();
    expect(g.log).toEqual([]);
    expect(state.isProcessing).toBe(false);
  });
});

describe('GameState', () => {
  it('select marks one cube at a time and announces only selections', () => {
    const events = new Emitter();
    const state = new GameState(events);
    const seen = [];
    events.on(EVENTS.SELECT, ({ cube }) => seen.push(cube));
    const board = new Board({ colorKeys: COLOR_KEYS.slice(0, 5), minMatchSize: 3 });
    board.reset(1);
    const [a, b] = board.cubes;
    state.select(a);
    expect([a.isSelected, a.scale]).toEqual([true, SELECTED_SCALE]);
    state.select(b);
    expect([a.isSelected, a.scale, b.isSelected]).toEqual([false, 1, true]);
    state.select(null);
    expect([b.isSelected, b.scale, state.selectedCube]).toEqual([false, 1, null]);
    expect(seen).toEqual([a, b]);
  });

  it('addScore adds and announces the new total', () => {
    const events = new Emitter();
    const state = new GameState(events, { score: 100 });
    const seen = [];
    events.on(EVENTS.SCORE, ({ score }) => seen.push(score));
    state.addScore(50);
    state.addScore(0);
    expect(state.score).toBe(150);
    expect(seen).toEqual([150, 150]);
  });
});

describe('Emitter', () => {
  it('calls listeners in subscription order, with the payload', () => {
    const e = new Emitter();
    const calls = [];
    e.on('x', (p) => calls.push(['first', p]));
    e.on('x', (p) => calls.push(['second', p]));
    e.on('y', () => calls.push(['other']));
    e.emit('x', 1);
    expect(calls).toEqual([['first', 1], ['second', 1]]);
  });

  it('unsubscribes, including from inside a listener without skipping the next one', () => {
    const e = new Emitter();
    const calls = [];
    const offA = e.on('x', () => { calls.push('a'); offA(); });
    e.on('x', () => calls.push('b'));
    e.emit('x');
    e.emit('x');
    expect(calls).toEqual(['a', 'b', 'b']);
    e.off('nothing', () => {});
    e.emit('nothing');
  });
});
