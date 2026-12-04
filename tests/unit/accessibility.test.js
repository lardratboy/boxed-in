/**
 * Accessibility (2.11): Reduce Motion (Auto follows the system's prefers-reduced-motion) stops
 * the spin, the pulses, the particles and the star drift, and turns popups into fades in place;
 * the Colorblind-safe palette keeps every pair of colors apart under each common color blindness.
 * The page's side (popups, CSS, the Effects and Colors panels) is in tests/e2e/accessibility.spec.js.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { COLOR_KEYS } from '../../src/config.js';
import { LogicalCube, Vec3 } from '../../src/core/cube.js';
import { CLASSIC_COLORS, COLORBLIND_COLORS, REWARDS, activeReward, findReward, rewardsUnlocked } from '../../src/core/rewards.js';
import { ColorManager } from '../../src/persistence/colors.js';
import { STORAGE_KEYS } from '../../src/persistence/storage.js';
import { SettingsManager, loadEffects } from '../../src/persistence/settings.js';
import { CubeAnimator } from '../../src/render/cube-animation.js';
import { InstancedCubeRenderer } from '../../src/render/cube-renderer.js';
import { startRenderLoop } from '../../src/render/loop.js';
import { ParticlePool } from '../../src/render/particles.js';
import {
  REDUCE_MOTION_CHOICES, REDUCED_MOTION_QUERY, connectReducedMotion, fadeInPlace, isMotionReduced,
} from '../../src/ui/motion.js';
import { VISION, closestPair, deltaE, seen } from './color-vision.js';
import { memoryStorage } from './original-source.js';

/** A media query list whose answer the test changes. */
function fakeSystem(reduces) {
  const listeners = [];
  const query = {
    matches: reduces, asked: null,
    addEventListener: (type, fn) => { if (type === 'change') listeners.push(fn); },
    set(v) { query.matches = v; listeners.forEach(fn => fn({ matches: v })); },
  };
  const matchMedia = (q) => { query.asked = q; return query; };
  return { query, matchMedia };
}

/** An element stand-in with a working classList. */
function fakeRoot() {
  const classes = new Set();
  return { classes, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
}

describe('Reduce Motion: the choice', () => {
  it('Auto follows the system, On and Off override it', () => {
    expect(REDUCE_MOTION_CHOICES).toEqual(['auto', 'on', 'off']);
    expect([isMotionReduced('auto', false), isMotionReduced('auto', true)]).toEqual([false, true]);
    expect([isMotionReduced('on', false), isMotionReduced('on', true)]).toEqual([true, true]);
    expect([isMotionReduced('off', false), isMotionReduced('off', true)]).toEqual([false, false]);
    expect(isMotionReduced(undefined, true)).toBe(true); // an unknown value counts as Auto
  });

  it('is a setting that defaults to Auto, in the Effects object with motion not yet reduced', () => {
    const fresh = new SettingsManager(memoryStorage());
    expect(fresh.get('reduceMotion')).toBe('auto');
    expect(loadEffects(fresh)).toMatchObject({ reduceMotion: 'auto', motionReduced: false });
    const saved = new SettingsManager(memoryStorage({ [STORAGE_KEYS.settings]: JSON.stringify({ reduceMotion: 'on' }) }));
    expect(loadEffects(saved).reduceMotion).toBe('on');
  });

  it('connectReducedMotion sets motionReduced and the page class, and follows the system as it changes', () => {
    const { query, matchMedia } = fakeSystem(false);
    const root = fakeRoot();
    const effects = { reduceMotion: 'auto', motionReduced: false };
    const motion = connectReducedMotion({ effects, matchMedia, root });
    expect(query.asked).toBe(REDUCED_MOTION_QUERY);
    expect([effects.motionReduced, root.classes.has('reduce-motion')]).toEqual([false, false]);

    query.set(true); // the player turns on reduced motion in the system while the game runs
    expect([effects.motionReduced, root.classes.has('reduce-motion'), motion.systemReduces()]).toEqual([true, true, true]);

    effects.reduceMotion = 'off';
    motion.update();
    expect([effects.motionReduced, root.classes.has('reduce-motion')]).toEqual([false, false]);
    query.set(false);
    query.set(true);
    expect(effects.motionReduced).toBe(false); // Off holds whatever the system says

    effects.reduceMotion = 'on';
    motion.update();
    query.set(false);
    expect([effects.motionReduced, root.classes.has('reduce-motion')]).toEqual([true, true]);
  });

  it('fadeInPlace keeps each keyframe\'s timing and opacity, holds one transform and drops the rest', () => {
    const frames = [
      { opacity: 0, transform: 'translateX(-50%) scale(0.3) rotate(4deg)', offset: 0 },
      { opacity: 1, transform: 'translateX(-50%) scale(1.2) rotate(4deg)', top: '40vh', offset: 0.1 },
      { transform: 'scale(2)', offset: 0.5 },
      { opacity: 0, transform: 'translateX(-200%)', top: '10vh', offset: 1 },
    ];
    expect(fadeInPlace(frames, 'translateX(-50%)')).toEqual([
      { opacity: 0, transform: 'translateX(-50%)', offset: 0 },
      { opacity: 1, transform: 'translateX(-50%)', offset: 0.1 },
      { opacity: 1, transform: 'translateX(-50%)', offset: 0.5 },
      { opacity: 0, transform: 'translateX(-50%)', offset: 1 },
    ]);
    expect(fadeInPlace([{ transform: 'scale(2)', offset: 0 }])).toEqual([{ opacity: 1, offset: 0 }]);
  });
});

describe('Reduce Motion: what stops moving', () => {
  const cubeAt = (x) => new LogicalCube(0, 0, 0, 'floor', 'red', new Vec3(x, 0, 0));

  it('cubes still slide to their places, but do not spin even with Spinning Cubes on', () => {
    const effects = { spinningCubes: true, motionReduced: true };
    const animator = new CubeAnimator(effects);
    const cube = cubeAt(0);
    cube.targetPos = new Vec3(5, 0, 0);
    for (let f = 0; f < 10; f++) animator.step([cube], 1000 + f * 16);
    expect(cube.position.x).toBeGreaterThan(3);
    expect(cube.rotationY).toBe(0);

    effects.motionReduced = false;
    cube.targetPos = new Vec3(0, 0, 0);
    animator.step([cube], 2000);
    expect(cube.rotationY).not.toBe(0);
  });

  it('a matched cube holds still instead of pulsing, then inflates and shrinks as before', () => {
    const scalesOver = (reduced) => {
      const cube = cubeAt(0);
      cube.matchPhase = 1;
      const animator = new CubeAnimator({ spinningCubes: false, motionReduced: reduced });
      return [0, 40, 80, 120, 160].map(t => { animator.step([cube], 1000 + t); return cube.scale; });
    };
    expect(new Set(scalesOver(true))).toEqual(new Set([1]));
    expect(new Set(scalesOver(false)).size).toBeGreaterThan(3);

    const cube = cubeAt(0);
    const animator = new CubeAnimator({ spinningCubes: false, motionReduced: true });
    cube.matchPhase = 2;
    for (let f = 0; f < 20; f++) animator.step([cube], 1000 + f * 16);
    expect(cube.scale).toBeCloseTo(1.2, 2);
    cube.isDying = true;
    const shrink = [];
    for (let f = 0; f < 5; f++) { animator.step([cube], 2000 + f * 16); shrink.push(cube.scale); }
    shrink.reduce((a, b) => { expect(a - b).toBeCloseTo(0.08, 6); return b; }); // a steady shrink, no wobble
  });

  it('the match flash and the selection cursor glow hold steady instead of pulsing', () => {
    let now = 0;
    const effects = { matchFlash: true, motionReduced: true };
    const r = new InstancedCubeRenderer(new THREE.Scene(), {
      colorKeys: () => ['red'], getColor: () => 0xff0000, effects, now: () => now, createTexture: () => new THREE.Texture(),
    });
    const matched = cubeAt(0), selected = cubeAt(2);
    matched.matchPhase = 1;
    selected.isSelected = true;
    const over = () => [0, 37, 81, 120, 199].map(t => {
      now = 1000 + t;
      r.render([matched, selected]);
      return [r.flashMesh.material.opacity, r.cursorGlow.material.opacity];
    });
    const still = over();
    expect(new Set(still.map(([f]) => f))).toEqual(new Set([0.275])); // the middle of its 0.15 to 0.4 pulse
    expect(new Set(still.map(([, c]) => c))).toEqual(new Set([0.4])); // the middle of its 0.1 to 0.7 pulse
    expect(r.flashMesh.count).toBe(1); // still drawn

    effects.motionReduced = false;
    const pulsing = over();
    expect(new Set(pulsing.map(([f]) => f)).size).toBe(5);
    expect(new Set(pulsing.map(([, c]) => c)).size).toBe(5);
  });

  it('a pop makes no particles', () => {
    const effects = { particleDensity: 'high', motionReduced: true };
    const pool = new ParticlePool(new THREE.Scene(), 100, { effects });
    pool.explode({ x: 0, y: 0, z: 0 }, 0xff0000);
    expect(pool.activeCount).toBe(0);
    effects.motionReduced = false;
    pool.explode({ x: 0, y: 0, z: 0 }, 0xff0000);
    expect(pool.activeCount).toBe(22);
  });

  describe('the frame loop', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('leaves the stars still', () => {
      vi.stubGlobal('requestAnimationFrame', () => 0); // one frame
      const frame = (effects) => {
        const starfield = new THREE.Group();
        const layer = new THREE.Object3D();
        layer.userData = { speed: 0.0005 };
        starfield.add(layer);
        startRenderLoop({
          cubes: () => [], animator: { step() {} }, cubeRenderer: { render() {} }, particles: { update() {} },
          starfield, renderer: { render() {} }, scene: null, camera: null, effects,
        });
        return [layer.rotation.x, layer.rotation.y];
      };
      expect(frame({ motionReduced: true })).toEqual([0, 0]);
      expect(frame({ motionReduced: false })[1]).toBeCloseTo(0.0005);
      expect(frame(undefined)[1]).toBeCloseTo(0.0005);
    });
  });
});

describe('the Colorblind-safe palette', () => {
  const kinds = ['protanopia', 'deuteranopia', 'tritanopia'];

  it('is open from level 1 beside Classic, in Level & Rewards, and never announced as a level reward', () => {
    const r = findReward('palette', 'colorblind');
    expect(r).toMatchObject({ kind: 'palette', name: 'Colorblind-safe', level: 1, colors: COLORBLIND_COLORS });
    expect(activeReward('palette', 'colorblind', 1)).toBe(r);
    expect(REWARDS.filter(x => x.kind === 'palette').map(x => x.id).slice(0, 2)).toEqual(['classic', 'colorblind']);
    expect(rewardsUnlocked(1, 100)).not.toContain(r);
  });

  it('colors all eight cubes, in 0x000000-0xFFFFFF', () => {
    expect(Object.keys(COLORBLIND_COLORS).sort()).toEqual([...COLOR_KEYS].sort());
    for (const v of Object.values(COLORBLIND_COLORS)) expect(Number.isInteger(v) && v >= 0 && v <= 0xffffff).toBe(true);
  });

  it('keeps every pair of colors in play apart (ΔE 22 or more) with each common color blindness, at 3 to 8 colors', () => {
    for (let n = 3; n <= 8; n++) {
      const keys = COLOR_KEYS.slice(0, n);
      for (const kind of ['typical', ...kinds]) {
        const { distance, pair } = closestPair(COLORBLIND_COLORS, keys, VISION[kind]);
        expect(distance, `${n} colors, ${kind}: ${pair}`).toBeGreaterThanOrEqual(22);
      }
    }
  });

  it('does better than Classic, whose red and green nearly meet with deuteranopia', () => {
    const classic = closestPair(CLASSIC_COLORS, COLOR_KEYS.slice(0, 6), VISION.deuteranopia);
    expect(classic.pair).toEqual(['red', 'green']);
    expect(classic.distance).toBeLessThan(12);
    for (const kind of kinds) {
      expect(closestPair(COLORBLIND_COLORS, COLOR_KEYS, VISION[kind]).distance, kind)
        .toBeGreaterThan(closestPair(CLASSIC_COLORS, COLOR_KEYS, VISION[kind]).distance);
    }
  });

  it('stays close to the Okabe–Ito colors it was tuned from, with gray neutral and every color light enough for the dark board', () => {
    const okabeIto = { red: 0xd55e00, green: 0x009e73, blue: 0x0072b2, yellow: 0xf0e442, magenta: 0xcc79a7, cyan: 0x56b4e9, orange: 0xe69f00 };
    for (const [k, v] of Object.entries(okabeIto)) expect(deltaE(seen(COLORBLIND_COLORS[k]), seen(v)), k).toBeLessThanOrEqual(12);
    expect(seen(COLORBLIND_COLORS.gray).slice(1).every(c => Math.abs(c) < 0.5)).toBe(true);
    for (const [k, v] of Object.entries(COLORBLIND_COLORS)) expect(seen(v)[0], k).toBeGreaterThanOrEqual(45);
  });

  it('is applied like any palette: saved as the colors, which the Colors panel can still edit', () => {
    const storage = memoryStorage();
    const colors = new ColorManager(storage);
    colors.applyPalette(COLORBLIND_COLORS);
    expect(colors.matches(COLORBLIND_COLORS)).toBe(true);
    expect(JSON.parse(storage.getItem(STORAGE_KEYS.colors)).colors).toEqual(Object.fromEntries(COLOR_KEYS.map(k => [k, COLORBLIND_COLORS[k]])));
    expect(new ColorManager(storage).getColorMap()).toEqual(colors.getColorMap());
  });
});
