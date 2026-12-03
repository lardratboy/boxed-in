/**
 * Levels (2.8): the lifetime score sets a level that never goes down, levels unlock cosmetic
 * rewards, and the rewards only recolor or relight (the default look is 0.9's).
 */
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { COLOR_KEYS, LEVELS } from '../../src/config.js';
import { canSwapMoore } from '../../src/core/adjacency.js';
import { Board } from '../../src/core/board.js';
import { levelFor, levelProgress, levelThreshold } from '../../src/core/levels.js';
import {
  CLASSIC_COLORS, CLASSIC_STARS, REWARDS, REWARD_KINDS, activeReward, findReward, rewardsOf, rewardsUnlocked,
} from '../../src/core/rewards.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Emitter } from '../../src/game/events.js';
import { GameState } from '../../src/game/game-state.js';
import { Turn } from '../../src/game/turn.js';
import { ColorManager, DEFAULT_COLOR_MAP } from '../../src/persistence/colors.js';
import { Progress } from '../../src/persistence/progress.js';
import { STORAGE_KEYS } from '../../src/persistence/storage.js';
import { trackProgress } from '../../src/persistence/track-progress.js';
import { CUBE_MATERIALS, InstancedCubeRenderer } from '../../src/render/cube-renderer.js';
import { createEnhancedStarfield, recolorStarfield } from '../../src/render/starfield.js';
import { levelUpToast } from '../../src/ui/level.js';
import { manualClock } from './manual-clock.js';
import { memoryStorage } from './original-source.js';

describe('level thresholds', () => {
  it('cost pointsPerStep more for each level than the one before', () => {
    expect(LEVELS.pointsPerStep).toBe(300);
    expect([1, 2, 3, 5, 10, 20].map(levelThreshold)).toEqual([0, 300, 900, 3000, 13500, 57000]);
    for (let l = 2; l < 300; l++) expect(levelThreshold(l + 1) - levelThreshold(l)).toBe(levelThreshold(l) - levelThreshold(l - 1) + 300);
  });

  it('levelFor gives the highest level a score has reached, with no cap', () => {
    for (let l = 2; l < 2000; l++) {
      expect(levelFor(levelThreshold(l)), `at ${l}`).toBe(l);
      expect(levelFor(levelThreshold(l) - 1), `just below ${l}`).toBe(l - 1);
    }
    for (const s of [0, -5, NaN, undefined]) expect(levelFor(/** @type {any} */ (s))).toBe(1);
    expect(levelFor(1e12)).toBeGreaterThan(80000);
  });

  it('levelProgress fills toward the next level, and is empty while a held level waits for the score', () => {
    expect(levelProgress(600, 2)).toEqual({ level: 2, from: 300, to: 900, fraction: 0.5 });
    expect(levelProgress(899, 2).fraction).toBeCloseTo(599 / 600);
    expect(levelProgress(800, 3)).toEqual({ level: 3, from: 900, to: 1800, fraction: 0 });
  });
});

describe('progress keeps the level', () => {
  const save = (stats) => memoryStorage({ [STORAGE_KEYS.progress]: JSON.stringify({ shapes: {}, stats }) });

  it('a 0.9 save starts at the level its lifetime score has earned', () => {
    for (const score of [0, 299, 300, 13500, 98765]) {
      const p = new Progress(save({ totalCubesCleared: 1, totalMatches: 1, maxCombo: 1, boxedInBonuses: 0, lifetimeScore: score }));
      expect(p.data.stats.level, `score ${score}`).toBe(levelFor(score));
    }
    expect(new Progress(memoryStorage()).data.stats.level).toBe(1);
  });

  it('a saved level above the score\'s is kept; one below is raised', () => {
    expect(new Progress(save({ lifetimeScore: 400, level: 6 })).data.stats.level).toBe(6);
    expect(new Progress(save({ lifetimeScore: 3000, level: 2 })).data.stats.level).toBe(5);
  });

  it('updateLevel raises it to the score\'s level and reports the rise, never lowers it, and does not save', () => {
    const s = memoryStorage();
    const p = new Progress(s);
    p.data.stats.lifetimeScore = 299;
    expect(p.updateLevel()).toBeNull();
    p.data.stats.lifetimeScore = 3100;
    expect(p.updateLevel()).toEqual({ from: 1, to: 5 });
    p.data.stats.lifetimeScore = 10;
    expect(p.updateLevel()).toBeNull();
    expect(p.data.stats.level).toBe(5);
    expect(s.getItem(STORAGE_KEYS.progress)).toBeNull();
    p.reset();
    expect(p.data.stats.level).toBe(1);
  });
});

/** The real turn flow and progress tracking, recording every level-up. */
function game(seed = 21) {
  const events = new Emitter();
  const state = new GameState(events);
  const board = new Board({ colorKeys: COLOR_KEYS.slice(0, 5), minMatchSize: 3 });
  board.reset(seed);
  const clock = manualClock();
  const turn = new Turn({ board, state, events, rules: { swapMode: 'free' }, schedule: clock.schedule });
  const storage = memoryStorage();
  const progress = new Progress(storage);
  const rises = [];
  progress.onLevelUp = (r) => rises.push({ ...r, saved: JSON.parse(storage.getItem(STORAGE_KEYS.progress)).stats.level });
  trackProgress(events, progress);
  state.hasUserInteracted = true;
  const rnd = mulberry32(seed);
  const move = () => {
    const live = board.cubes.filter((c) => !c.isDying && c.matchPhase === 0);
    for (let tries = 0; ; tries++) {
      const a = live[Math.floor(rnd() * live.length)];
      const near = live.filter((c) => c !== a && canSwapMoore(a, c));
      const b = near[Math.floor(rnd() * near.length)];
      [a.colorKey, b.colorKey] = [b.colorKey, a.colorKey];
      const ok = board.findMatches().length > 0;
      [a.colorKey, b.colorKey] = [b.colorKey, a.colorKey];
      if (ok || tries > 80) { turn.trySwap(a, b); clock.runAll(); return; }
    }
  };
  return { state, progress, rises, move, turn };
}

describe('live play raises the level', () => {
  it('to the lifetime score\'s level after each move, announcing each rise once it is saved', () => {
    const g = game();
    for (let i = 0; i < 120; i++) {
      g.move();
      expect(g.progress.data.stats.level).toBe(levelFor(g.progress.data.stats.lifetimeScore));
    }
    expect(g.rises.length).toBeGreaterThan(2);
    g.rises.forEach((r, i) => {
      expect(r.saved).toBe(r.to);
      expect(r.from).toBe(i === 0 ? 1 : g.rises[i - 1].to);
      expect(r.to).toBeGreaterThan(r.from);
    });
  });

  it('but not before the first click or in replay, and never back down when replay rewinds the score', () => {
    for (const flags of [{ hasUserInteracted: false }, { replayAnimating: true }]) {
      const g = game();
      Object.assign(g.state, flags);
      for (let i = 0; i < 40; i++) g.move();
      expect(g.progress.data.stats.level).toBe(1);
      expect(g.rises).toEqual([]);
    }
    const g = game();
    while (g.progress.data.stats.level < 6) g.move();
    const held = g.progress.data.stats.level;
    g.state.score = 0; // Play From Here adopts an older score
    g.move();
    expect(g.progress.data.stats.lifetimeScore).toBeLessThan(levelThreshold(held));
    expect(g.progress.data.stats.level).toBe(held);
  });

  it('also when a new game cancels a chain that had scored bonuses', () => {
    const g = game();
    g.state.score = levelThreshold(4) - 1;
    g.progress.data.stats.lifetimeScore = g.state.score;
    g.state.isProcessing = true; // a chain under way...
    g.state.addScore(5); // ...that scored a bonus
    g.turn.cancel();
    expect(g.rises.map(({ from, to }) => ({ from, to }))).toEqual([{ from: 1, to: 4 }]);
  });
});

describe('rewards', () => {
  it('each kind has Classic at level 1, then rewards in unlock order with unique ids', () => {
    for (const kind of Object.keys(REWARD_KINDS)) {
      const list = rewardsOf(/** @type {any} */ (kind));
      expect(list[0]).toMatchObject({ id: 'classic', level: 1 });
      expect(new Set(list.map((r) => r.id)).size).toBe(list.length);
      expect(list.length).toBeGreaterThan(2);
    }
    const levels = REWARDS.map((r) => r.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(Math.max(...levels)).toBe(20);
  });

  it('Classic is 0.9\'s look: its colors are the default colors, its stars the original tints', () => {
    expect(DEFAULT_COLOR_MAP).toBe(CLASSIC_COLORS);
    expect(CLASSIC_COLORS).toEqual({
      red: 0xff0000, green: 0x33cc00, blue: 0x0000ff, yellow: 0xfffd00, magenta: 0xac00dc, cyan: 0x00ddff, gray: 0xaaaaaa, orange: 0xeaaa04,
    });
    expect(CLASSIC_STARS).toEqual([0xffffff, 0x88ccff, 0xffddaa]);
  });

  it('every palette colors all eight cubes, with colors far enough apart to tell apart', () => {
    const rgb = (n) => [n >> 16, (n >> 8) & 255, n & 255];
    for (const p of rewardsOf('palette')) {
      expect(Object.keys(p.colors).sort(), p.id).toEqual([...COLOR_KEYS].sort());
      const values = Object.values(p.colors);
      for (const v of values) expect(Number.isInteger(v) && v >= 0 && v <= 0xffffff).toBe(true);
      let min = Infinity;
      for (let i = 0; i < values.length; i++) {
        for (let j = i + 1; j < values.length; j++) {
          const [a, b] = [rgb(values[i]), rgb(values[j])];
          min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
        }
      }
      expect(min, p.id).toBeGreaterThan(80); // Classic's closest pair, yellow and orange, is 86 apart
    }
  });

  it('every cube style has a material, and every starfield three tints', () => {
    expect(Object.keys(CUBE_MATERIALS).sort()).toEqual(rewardsOf('cubes').map((r) => r.id).sort());
    for (const s of rewardsOf('stars')) expect(s.stars).toHaveLength(3);
  });

  it('activeReward uses the choice only while it is unlocked, else Classic', () => {
    expect(activeReward('cubes', 'glossy', 10).id).toBe('glossy');
    expect(activeReward('cubes', 'glossy', 9).id).toBe('classic');
    expect(activeReward('stars', 'no-such', 99).id).toBe('classic');
    expect(activeReward('stars', undefined, 1).id).toBe('classic');
  });

  it('rewardsUnlocked lists what a rise unlocks, and the toast names it', () => {
    expect(rewardsUnlocked(1, 4).map((r) => r.id)).toEqual(['nebula', 'neon', 'matte']);
    expect(rewardsUnlocked(4, 5)).toEqual([]);
    expect(levelUpToast({ from: 1, to: 3 })).toEqual({ icon: '⭐', title: 'Level 3!', text: ' Unlocked: Nebula starfield, Neon palette' });
    expect(levelUpToast({ from: 4, to: 5 }).text).toBe(' Next reward at level 6');
    expect(levelUpToast({ from: 20, to: 21 }).text).toBe(' Keep going!');
  });
});

describe('applying rewards', () => {
  it('a palette sets and saves the colors, keeping a saved map\'s order; matches() tells which is in use', () => {
    const order = ['cyan', 'red', 'green', 'blue', 'yellow', 'magenta', 'gray', 'orange'];
    const s = memoryStorage({ [STORAGE_KEYS.colors]: JSON.stringify({ colors: Object.fromEntries(order.map((k) => [k, DEFAULT_COLOR_MAP[k]])) }) });
    const c = new ColorManager(s);
    const neon = findReward('palette', 'neon');
    expect(c.matches(CLASSIC_COLORS)).toBe(true);
    c.applyPalette(neon.colors);
    expect(c.matches(neon.colors)).toBe(true);
    expect(c.matches(CLASSIC_COLORS)).toBe(false);
    const saved = JSON.parse(s.getItem(STORAGE_KEYS.colors)).colors;
    expect(Object.keys(saved)).toEqual(order);
    expect(saved).toEqual(neon.colors);
  });

  it('recoloring the starfield in Classic gives back exactly the stars it was made with', () => {
    const make = (tints) => createEnhancedStarfield({ random: mulberry32(3), texture: new THREE.Texture(), tints });
    const colorsOf = (g) => g.children.map((l) => Array.from(l.geometry.getAttribute('customColor').array));
    const positionsOf = (g) => g.children.map((l) => Array.from(l.geometry.getAttribute('position').array));
    const classic = make(undefined), aurora = make(findReward('stars', 'aurora').stars);
    expect(colorsOf(aurora)).not.toEqual(colorsOf(classic));
    const field = make(undefined);
    recolorStarfield(field, findReward('stars', 'aurora').stars);
    expect(colorsOf(field)).toEqual(colorsOf(aurora));
    expect(positionsOf(field)).toEqual(positionsOf(classic));
    recolorStarfield(field, CLASSIC_STARS);
    expect(colorsOf(field)).toEqual(colorsOf(classic));
  });

  it('the cube renderer draws each cube style\'s material, and Classic as 0.9 did', () => {
    let style = 'classic';
    const r = new InstancedCubeRenderer(new THREE.Scene(), {
      colorKeys: () => ['red', 'blue'], getColor: (k) => DEFAULT_COLOR_MAP[k], effects: { matchFlash: true },
      createTexture: () => new THREE.Texture(), cubeStyle: () => style,
    });
    const mat = () => r.meshes.red.material;
    expect(mat()).toBeInstanceOf(THREE.MeshPhongMaterial);
    expect([mat().shininess, mat().transparent]).toEqual([100, false]);
    for (const [id, type] of [['matte', THREE.MeshLambertMaterial], ['glossy', THREE.MeshPhongMaterial], ['glass', THREE.MeshPhongMaterial]]) {
      style = id;
      r.updateTextures(false);
      expect(mat(), id).toBeInstanceOf(type);
    }
    expect(mat().transparent).toBe(true);
    style = 'unknown';
    r.updateTextures(false);
    expect(mat().shininess).toBe(100);
  });
});
