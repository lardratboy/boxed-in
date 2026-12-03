/**
 * Personal records (2.7): the best single move by points, the longest chain (maxCombo) and the
 * most cubes cleared in one move. The turn flow reports what each move scored (movePoints on
 * CHAIN_END), progress keeps the records in boxedIn_goals, and beating one worth celebrating
 * calls progress.onRecord.
 */
import { describe, it, expect } from 'vitest';
import { COLOR_KEYS, RECORDS } from '../../src/config.js';
import { canSwapMoore } from '../../src/core/adjacency.js';
import { Board } from '../../src/core/board.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Emitter, EVENTS } from '../../src/game/events.js';
import { GameState } from '../../src/game/game-state.js';
import { Turn } from '../../src/game/turn.js';
import { STORAGE_KEYS } from '../../src/persistence/storage.js';
import { Progress, RECORD_STATS, celebrates } from '../../src/persistence/progress.js';
import { trackProgress } from '../../src/persistence/track-progress.js';
import { manualClock } from './manual-clock.js';
import { memoryStorage } from './original-source.js';

/** A real turn flow, progress and tracking on a seeded board; every CHAIN_END and celebration is kept. */
function game({ seed = 7, colors = 5, minMatchSize = 3, saved } = {}) {
  const events = new Emitter();
  const state = new GameState(events);
  const board = new Board({ colorKeys: COLOR_KEYS.slice(0, colors), minMatchSize });
  board.reset(seed);
  const clock = manualClock();
  const turn = new Turn({ board, state, events, rules: { swapMode: 'free' }, schedule: clock.schedule });
  const storage = memoryStorage(saved ? { [STORAGE_KEYS.progress]: JSON.stringify(saved) } : {});
  const progress = new Progress(storage);
  const celebrated = [], ends = [], bonuses = [];
  progress.onRecord = (records) => celebrated.push(records);
  events.on(EVENTS.BONUS, (b) => bonuses.push(b.points));
  events.on(EVENTS.CHAIN_END, (e) => ends.push(e));
  trackProgress(events, progress);
  state.score = progress.data.stats.lifetimeScore;
  state.hasUserInteracted = true;
  return { board, state, turn, clock, progress, storage, celebrated, ends, bonuses };
}

/** Swap two neighbors (usually a pair that makes a match), resolve the whole chain. */
function playMove(g, rnd) {
  const live = g.board.cubes.filter((c) => !c.isDying && c.matchPhase === 0);
  const pick = () => {
    const a = live[Math.floor(rnd() * live.length)];
    const near = live.filter((c) => c !== a && canSwapMoore(a, c));
    return [a, near[Math.floor(rnd() * near.length)]];
  };
  const makesMatch = ([a, b]) => {
    [a.colorKey, b.colorKey] = [b.colorKey, a.colorKey];
    const found = g.board.findMatches().length > 0;
    [a.colorKey, b.colorKey] = [b.colorKey, a.colorKey];
    return found;
  };
  let pair = pick();
  for (let tries = 0; tries < 60 && rnd() < 0.95 && !makesMatch(pair); tries++) pair = pick();
  const [a, b] = pair;
  g.bonuses.length = 0;
  const before = g.state.score;
  g.turn.trySwap(a, b);
  g.clock.runAll();
  return { scored: g.state.score - before, bonusPoints: g.bonuses.reduce((x, y) => x + y, 0) };
}

describe('the turn flow reports what each move scored (CHAIN_END movePoints)', () => {
  it('is the score the move added: its bonuses plus its chain score', () => {
    const g = game();
    const rnd = mulberry32(3);
    let withBonus = 0;
    for (let i = 0; i < 60; i++) {
      const { scored, bonusPoints } = playMove(g, rnd);
      const end = g.ends.at(-1);
      expect(end.movePoints, `move ${i}`).toBe(scored);
      expect(end.movePoints, `move ${i}`).toBe(bonusPoints + end.points);
      if (bonusPoints > 0) withBonus++;
    }
    expect(withBonus).toBeGreaterThan(0);
  });

  it('is 0 before the first click, when nothing scores', () => {
    const g = game();
    g.state.hasUserInteracted = false;
    const rnd = mulberry32(4);
    for (let i = 0; i < 10; i++) playMove(g, rnd);
    expect(g.ends.map((e) => e.movePoints)).toEqual(g.ends.map(() => 0));
    expect(g.ends.some((e) => e.cubesCleared > 0)).toBe(true);
  });
});

describe('progress keeps the personal records', () => {
  it('as the best of every live move, saved with the lifetime score', () => {
    const g = game();
    const rnd = mulberry32(5);
    for (let i = 0; i < 80; i++) playMove(g, rnd);
    const live = g.ends.filter((e) => e.cubesCleared > 0);
    const stats = g.progress.data.stats;
    expect(stats.bestMovePoints).toBe(Math.max(...live.map((e) => e.movePoints)));
    expect(stats.bestMoveCubes).toBe(Math.max(...live.map((e) => e.cubesCleared)));
    expect(stats.maxCombo).toBe(Math.max(...live.map((e) => e.comboLevel)));
    expect(JSON.parse(g.storage.getItem(STORAGE_KEYS.progress)).stats).toEqual(stats);
  });

  it('but not from moves before the first click or replayed moves', () => {
    for (const flags of [{ hasUserInteracted: false }, { replayAnimating: true }]) {
      const g = game();
      Object.assign(g.state, flags);
      const rnd = mulberry32(6);
      for (let i = 0; i < 20; i++) playMove(g, rnd);
      expect(g.ends.some((e) => e.cubesCleared > 0)).toBe(true);
      expect(g.progress.data.stats).toMatchObject({ bestMovePoints: 0, bestMoveCubes: 0, maxCombo: 0 });
      expect(g.celebrated).toEqual([]);
    }
  });

  it('a 0.9 save loads them as 0 and keeps everything else', () => {
    const stats09 = { totalCubesCleared: 500, totalMatches: 90, maxCombo: 6, boxedInBonuses: 1, lifetimeScore: 9000 };
    const p = new Progress(memoryStorage({ [STORAGE_KEYS.progress]: JSON.stringify({ shapes: {}, stats: stats09 }) }));
    expect(p.data.stats).toMatchObject({ ...stats09, bestMovePoints: 0, bestMoveCubes: 0 });
    for (const { key } of RECORD_STATS) expect(p.getDefaultData().stats[key]).toBe(0);
  });

  it('beatenRecords lists only the records a move beats (ties do not count), and changes nothing', () => {
    const p = new Progress(memoryStorage());
    Object.assign(p.data.stats, { bestMovePoints: 300, maxCombo: 4, bestMoveCubes: 20 });
    const before = JSON.stringify(p.data);
    expect(p.beatenRecords({ points: 300, chain: 4, cubes: 20 })).toEqual([]);
    expect(p.beatenRecords({ points: 301, chain: 3, cubes: 25 })).toEqual([
      { key: 'bestMovePoints', value: 301, previous: 300 },
      { key: 'bestMoveCubes', value: 25, previous: 20 },
    ]);
    expect(p.beatenRecords({ points: 1, chain: 5, cubes: 1 })).toEqual([{ key: 'maxCombo', value: 5, previous: 4 }]);
    expect(JSON.stringify(p.data)).toBe(before);
  });
});

describe('beating a record is celebrated', () => {
  const at = (k) => RECORDS.celebrateFrom[k];

  it('only once the record it beats is worth it (RECORDS.celebrateFrom)', () => {
    for (const { key } of RECORD_STATS) {
      expect(celebrates({ key, value: at(key) + 1, previous: at(key) })).toBe(true);
      expect(celebrates({ key, value: at(key), previous: at(key) - 1 })).toBe(false);
    }
    // The chain's threshold is the combo teaser's (ui/hud.js: bestCombo >= 3).
    expect(at('maxCombo')).toBe(3);
  });

  it('with every record worth celebrating that the move beat, once per move', () => {
    const saved = { shapes: {}, stats: { lifetimeScore: 0, bestMovePoints: at('bestMovePoints'), maxCombo: 99, bestMoveCubes: 0 } };
    const g = game({ saved });
    const rnd = mulberry32(8);
    const expected = [];
    for (let i = 0; i < 150; i++) {
      const before = { ...g.progress.data.stats };
      playMove(g, rnd);
      const e = g.ends.at(-1);
      const records = [];
      if (e.movePoints > before.bestMovePoints) records.push({ key: 'bestMovePoints', value: e.movePoints, previous: before.bestMovePoints });
      if (e.cubesCleared > before.bestMoveCubes && before.bestMoveCubes >= at('bestMoveCubes')) {
        records.push({ key: 'bestMoveCubes', value: e.cubesCleared, previous: before.bestMoveCubes });
      }
      if (records.length) expected.push(records);
    }
    expect(g.celebrated).toEqual(expected);
    // Both kinds happened, so the test means something: a points record, and a cubes record past
    // the quiet early ones.
    expect(g.celebrated.flat().map((r) => r.key)).toEqual(expect.arrayContaining(['bestMovePoints', 'bestMoveCubes']));
    expect(g.progress.data.stats.bestMoveCubes).toBeGreaterThan(at('bestMoveCubes'));
  });

  it('never for a new player\'s first move, which sets every record from 0', () => {
    const g = game();
    const rnd = mulberry32(9);
    while (!g.ends.some((e) => e.cubesCleared > 0)) playMove(g, rnd);
    expect(g.progress.data.stats.bestMovePoints).toBeGreaterThan(0);
    expect(g.celebrated).toEqual([]);
  });
});
