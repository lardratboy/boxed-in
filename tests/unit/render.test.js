import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { COLOR_KEYS, COLOR_LETTERS, COLOR_NUMBERS } from '../../src/config.js';
import { Board } from '../../src/core/board.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Emitter, EVENTS } from '../../src/game/events.js';
import { DEFAULT_COLOR_MAP } from '../../src/persistence/colors.js';
import { CubeAnimator, ROTATION_SPEED } from '../../src/render/cube-animation.js';
import { InstancedCubeRenderer, createColorTexture } from '../../src/render/cube-renderer.js';
import { ParticlePool, connectParticles } from '../../src/render/particles.js';
import { fitCameraToBoard, getBoardBounds } from '../../src/render/scene.js';
import { createEnhancedStarfield, createStarTexture, rotateStarfield } from '../../src/render/starfield.js';
import {
  loadOriginalClass, loadOriginalConst, loadOriginalDeclarations, loadOriginalFunction, loadOriginalFunctions,
} from './original-source.js';

/**
 * Differential tests for render/: every module against the original's own code, both
 * running on the game's three.js (r128 until 2.10, the current release since), so they
 * compare what the code hands to three.js. WebGL itself can't run in Node; render-parity
 * covers the pixels in the browser, and three-upgrade.test.js pins what 2.10 changed.
 */

/**
 * The blend function a material draws with, as [equation, src, dst, srcAlpha, dstAlpha], on the
 * three.js it runs on: the original on r128, the game since 2.10 on the current release. The two
 * releases make different functions of AdditiveBlending (alpha at weight SRC_ALPHA, then ONE since
 * r178), so the game asks for r128's with CustomBlending (render/legacy-look.js).
 * @param {THREE.Material} m @param {'r128'|'current'} three
 */
function blendFunction(m, three) {
  const { AddEquation: add, SrcAlphaFactor: srcAlpha, OneFactor: one } = THREE;
  if (m.blending === THREE.AdditiveBlending) return three === 'r128' ? [add, srcAlpha, one, srcAlpha, one] : [add, srcAlpha, one, one, one];
  if (m.blending === THREE.CustomBlending) return [m.blendEquation, m.blendSrc, m.blendDst, m.blendSrcAlpha ?? m.blendSrc, m.blendDstAlpha ?? m.blendDst];
  return [m.blending];
}

/** Math with a seeded random, for the original's free `Math`. */
const seededMath = (seed) => { const m = Object.create(Math); m.random = mulberry32(seed); return m; };

/** A document whose canvases log every 2D-context call, so drawings can be compared. */
function fakeDocument(log) {
  let gradients = 0;
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (...args) => {
      log.push(['call', k, ...args]);
      if (k === 'createRadialGradient') {
        const id = `gradient${gradients++}`;
        return { id, addColorStop: (...a) => log.push([id, 'addColorStop', ...a]) };
      }
      return undefined;
    }),
    set: (t, k, v) => { log.push(['set', k, v?.id ?? v]); t[k] = v; return true; },
  });
  return {
    createElement: (tag) => {
      const canvas = { tag, getContext: (kind) => { log.push(['getContext', kind]); return ctx; } };
      return new Proxy(canvas, { set: (t, k, v) => { log.push(['canvas', k, v]); t[k] = v; return true; } });
    },
  };
}

describe('createColorTexture matches the original', () => {
  it('draws the same face for every color, in letters and in numbers', () => {
    const colorNumbers = loadOriginalConst('colorNumbers'), colorLetters = loadOriginalConst('colorLetters');
    expect([COLOR_NUMBERS, COLOR_LETTERS]).toEqual([colorNumbers, colorLetters]);
    for (const key of COLOR_KEYS) {
      for (const useNumbers of [false, true, undefined]) {
        const theirs = [], ours = [];
        const original = loadOriginalFunction('createColorTexture', { document: fakeDocument(theirs), THREE, colorNumbers, colorLetters });
        const a = original(key, DEFAULT_COLOR_MAP[key], useNumbers);
        const b = createColorTexture(key, DEFAULT_COLOR_MAP[key], useNumbers, fakeDocument(ours));
        expect(ours).toEqual(theirs);
        expect(ours).toContainEqual(['call', 'fillText', (useNumbers ? COLOR_NUMBERS : COLOR_LETTERS)[key], 64, 66]);
        expect(b).toBeInstanceOf(THREE.CanvasTexture);
        expect(a.constructor).toBe(b.constructor);
      }
    }
  });
});

describe('starfield matches the original', () => {
  it('draws the same star sprite', () => {
    const theirs = [], ours = [];
    loadOriginalFunction('createStarTexture', { document: fakeDocument(theirs), THREE })();
    createStarTexture(fakeDocument(ours));
    expect(ours).toEqual(theirs);
    expect(ours.filter((e) => e[1] === 'addColorStop')).toHaveLength(4);
  });

  it('builds the same layers from the same random numbers', () => {
    const texture = new THREE.Texture();
    const original = loadOriginalFunction('createEnhancedStarfield', { THREE, Math: seededMath(9), createStarTexture: () => texture });
    const describeField = (g, three) => g.children.map((p) => ({
      // userData.shades (2.8) is ours alone: each star's shade, kept for recolorStarfield.
      type: p.type, userData: { speed: p.userData.speed },
      position: Array.from(p.geometry.attributes.position.array),
      customColor: Array.from(p.geometry.attributes.customColor.array),
      size: Array.from(p.geometry.attributes.size.array),
      material: [p.material.vertexShader, p.material.fragmentShader, p.material.transparent, blendFunction(p.material, three),
        p.material.depthWrite, p.material.uniforms.uTexture.value === texture],
    }));
    const theirs = describeField(original(), 'r128');
    expect(describeField(createEnhancedStarfield({ random: mulberry32(9), texture }), 'current')).toEqual(theirs);
    expect(theirs.map((l) => l.size.length)).toEqual([1200, 600, 150]);
  });
});

describe('ParticlePool matches the original', () => {
  it('spawns, moves, ages and recycles particles identically', () => {
    const effectsA = { particleDensity: 'normal' }, effectsB = { particleDensity: 'normal' };
    const Original = loadOriginalClass('ParticlePool', { THREE, Math: seededMath(4), flairSettings: effectsA });
    const theirs = new Original(new THREE.Scene(), 300);
    const ours = new ParticlePool(new THREE.Scene(), 300, { effects: effectsB, random: mulberry32(4) });
    const state = (p) => [p.positions, p.velocities, p.colors, p.lifes, p.activeIndices].map((a) => Array.from(a))
      .concat([p.activeCount, p.nextFree, p.points.visible, p.geometry.attributes.position.version, p.geometry.attributes.color.version]);
    const choose = mulberry32(5);
    for (let frame = 0; frame < 400; frame++) {
      if (frame % 7 === 0) {
        const density = ['low', 'normal', 'high', 'bogus'][Math.floor(choose() * 4)];
        effectsA.particleDensity = density; effectsB.particleDensity = density;
        const pos = { x: choose() * 6, y: choose() * 6, z: choose() * 6 };
        const color = DEFAULT_COLOR_MAP[COLOR_KEYS[Math.floor(choose() * 8)]];
        const override = choose() < 0.2 ? 1 + Math.floor(choose() * 60) : undefined; // sometimes overflows the pool
        theirs.explode(pos, color, override); ours.explode(pos, color, override);
      }
      theirs.update(); ours.update();
      expect(state(ours), `frame ${frame}`).toEqual(state(theirs));
    }
  });

  it('bursts from each popping cube in its color (CUBE_POP)', () => {
    const events = new Emitter();
    const calls = [];
    connectParticles(events, { explode: (...a) => calls.push(a) }, { colorOf: (k) => `hex:${k}` });
    const cube = { position: { x: 1, y: 2, z: 3 }, colorKey: 'blue' };
    events.emit(EVENTS.CUBE_POP, { cube, groupIndex: 0, index: 0, interacted: false });
    expect(calls).toEqual([[cube.position, 'hex:blue']]);
  });

  it('bursts in the color the cubes are drawn in, which changes when the colors are applied (fixed in 2.3)', () => {
    const colors = { ...DEFAULT_COLOR_MAP };
    const renderer = new InstancedCubeRenderer(new THREE.Scene(), {
      colorKeys: () => COLOR_KEYS.slice(0, 6), getColor: (k) => colors[k], effects: { matchFlash: true },
      createTexture: () => new THREE.Texture(),
    });
    const events = new Emitter();
    const calls = [];
    connectParticles(events, { explode: (_, hex) => calls.push(hex) }, renderer);
    const pop = () => events.emit(EVENTS.CUBE_POP, { cube: { position: {}, colorKey: 'red' }, groupIndex: 0, index: 0 });
    pop();
    colors.red = 0x123456;   // edited in the Colors panel, not applied yet: cubes are still the old red
    pop();
    renderer.updateTextures(false); // Apply
    pop();
    expect(calls).toEqual([DEFAULT_COLOR_MAP.red, DEFAULT_COLOR_MAP.red, 0x123456]);
  });
});

describe('InstancedCubeRenderer matches the original', () => {
  /** Everything the renderer hands to three.js or answers to raycasts. */
  function describeRenderer(r, cubes) {
    const idOf = (c) => (c ? cubes.indexOf(c) : c);
    return {
      children: r.scene.children.map((o) => [o.type, o.userData?.colorKey ?? null, o.renderOrder, o.frustumCulled]),
      meshes: Object.entries(r.meshes).map(([k, m]) => [k, m.count, Array.from(m.instanceMatrix.array.slice(0, m.count * 16)),
        m.material.type, m.material.map.name, m.material.shininess, m.castShadow, m.receiveShadow,
        m.instanceMatrix.usage, m.instanceMatrix.version]),
      flash: [r.flashMesh.count, Array.from(r.flashMesh.instanceMatrix.array.slice(0, r.flashMesh.count * 16)),
        r.flashMesh.material.opacity, r.flashMesh.instanceMatrix.version],
      cursor: [r.cursor.visible, r.cursor.position.toArray(), r.cursor.scale.toArray(), r.cursorGlow.material.opacity],
      lookup: Object.fromEntries(Object.entries(r.instanceLookup).map(([k, m]) => [k, Object.entries(m).map(([i, c]) => [i, idOf(c)])])),
      hits: Object.entries(r.meshes).flatMap(([, m]) => Array.from({ length: m.count + 1 }, (_, i) => idOf(r.getCubeFromIntersect({ object: m, instanceId: i })))),
      miss: r.getCubeFromIntersect({ object: { userData: { colorKey: 'nope' } }, instanceId: 0 }),
    };
  }

  it('draws the same instances, flash and cursor, frame after frame', () => {
    const board = new Board({ colorKeys: COLOR_KEYS, minMatchSize: 3 });
    board.reset(77);
    const cubes = board.cubes;
    const stubTexture = (key, hex, useNumbers) => { const t = new THREE.Texture(); t.name = `${key}:${hex}:${useNumbers}`; return t; };
    const colors = { ...DEFAULT_COLOR_MAP };
    let now = 1000;
    const scopeA = {
      THREE, activeColorKeys: COLOR_KEYS.slice(0, 5), colorManager: { getColor: (k) => colors[k] },
      createColorTexture: stubTexture, flairSettings: { matchFlash: true }, performance: { now: () => now },
    };
    const live = { activeColorKeys: scopeA.activeColorKeys };
    const effects = { matchFlash: true };
    const { InstancedCubeRenderer: Original } = loadOriginalDeclarations(['class InstancedCubeRenderer {'], scopeA);
    const theirs = new Original(new THREE.Scene());
    const ours = new InstancedCubeRenderer(new THREE.Scene(), {
      colorKeys: () => live.activeColorKeys, getColor: (k) => colors[k], effects, now: () => now, createTexture: stubTexture,
    });
    expect(describeRenderer(ours, cubes)).toEqual(describeRenderer(theirs, cubes));

    const rnd = mulberry32(8);
    for (let frame = 0; frame < 200; frame++) {
      now += 16.7;
      for (const c of cubes) {
        if (rnd() < 0.3) { c.position.x = rnd() * 6; c.position.y = rnd() * 6; c.position.z = rnd() * 6; }
        if (rnd() < 0.2) c.rotationY = (rnd() - 0.5) * 10;
        if (rnd() < 0.2) c.scale = rnd() * 1.3;
        if (rnd() < 0.1) c.matchPhase = Math.floor(rnd() * 3);
        if (rnd() < 0.05) c.isDying = !c.isDying;
        c.isSelected = false;
      }
      if (rnd() < 0.6) cubes[Math.floor(rnd() * cubes.length)].isSelected = true;
      if (rnd() < 0.1) { effects.matchFlash = !effects.matchFlash; scopeA.flairSettings.matchFlash = effects.matchFlash; }
      if (frame % 50 === 49) {
        // Change the color count, colors and symbols, as the Settings and Colors panels do.
        const n = 5 + Math.floor(rnd() * 4);
        scopeA.activeColorKeys = live.activeColorKeys = COLOR_KEYS.slice(0, n);
        colors.red = Math.floor(rnd() * 0xffffff);
        const useNumbers = rnd() < 0.5;
        theirs.updateTextures(useNumbers); ours.updateTextures(useNumbers);
      }
      theirs.render(cubes); ours.render(cubes);
      expect(describeRenderer(ours, cubes), `frame ${frame}`).toEqual(describeRenderer(theirs, cubes));
    }
  });
});

describe('camera fit matches the original', () => {
  it('frames the board at the same distance and angle for every screen size', () => {
    const scope = { THREE, camera: null, window: {}, SCREEN_BORDER: loadOriginalConst('SCREEN_BORDER'), cameraDirection: new THREE.Vector3(1, 1, 1).normalize() };
    const original = loadOriginalFunctions(['getBoardBounds', 'fitCameraToBoard'], scope);
    const b = original.getBoardBounds();
    expect(getBoardBounds()).toEqual(b);
    scope.cameraTarget = new THREE.Vector3().addVectors(b.min, b.max).multiplyScalar(0.5);
    const camera = () => { const c = new THREE.PerspectiveCamera(45, 1, 0.1, 200); c.position.set(16, 16, 16); c.lookAt(0, 0, 0); return c; };
    const sizes = [[1280, 720], [1920, 1080], [390, 844], [844, 390], [768, 1024], [320, 480], [2560, 1440], [100, 100], [3000, 500]];
    for (const [w, h] of sizes) {
      scope.camera = camera(); scope.window.innerWidth = w; scope.window.innerHeight = h;
      original.fitCameraToBoard();
      const ours = camera();
      fitCameraToBoard(ours, w, h);
      const view = (c) => [c.aspect, c.position.toArray(), c.quaternion.toArray(), Array.from(c.projectionMatrix.elements), Array.from(c.matrixWorld.elements)];
      expect(view(ours), `${w}x${h}`).toEqual(view(scope.camera));
    }
  });
});

describe('per-frame animation matches the original animate()', () => {
  it('moves, spins, pulses and shrinks cubes and drifts the starfield identically', () => {
    const makeCubes = () => { const b = new Board({ colorKeys: COLOR_KEYS.slice(0, 6), minMatchSize: 3 }); b.reset(31); return b.cubes; };
    const makeStars = () => {
      const g = new THREE.Group();
      for (const speed of [0.00015, 0.0003, 0.0005, undefined]) { const p = new THREE.Object3D(); p.userData = speed ? { speed } : {}; g.add(p); }
      return g;
    };
    let now = 5000;
    const effectsA = { spinningCubes: true }, effectsB = { spinningCubes: true };
    const scope = {
      requestAnimationFrame: () => {}, globalRotationPhase: 0, ROTATION_SPEED: loadOriginalConst('ROTATION_SPEED'),
      performance: { now: () => now }, logicalCubes: makeCubes(), flairSettings: effectsA,
      cubeRenderer: { render() {} }, particles: { update() {} }, starfield: makeStars(), renderer: { render() {} },
      scene: null, camera: null,
    };
    expect(ROTATION_SPEED).toBe(scope.ROTATION_SPEED);
    const { animate } = loadOriginalFunctions(['animate'], scope);
    const cubes = makeCubes(), stars = makeStars(), animator = new CubeAnimator(effectsB);
    const frame = () => { animator.step(cubes, now); if (stars.visible) rotateStarfield(stars); };
    const view = (cs, st) => [cs.map((c) => [c.position.x, c.position.y, c.position.z, c.rotationY, c.scale]),
      st.children.map((l) => [l.rotation.x, l.rotation.y])];

    const rndA = mulberry32(12), rndB = mulberry32(12);
    const disturb = (cs, st, effects, rnd) => {
      for (const c of cs) {
        if (rnd() < 0.3) { c.targetPos.x = rnd() * 8; c.targetPos.z = rnd() * 8; }
        if (rnd() < 0.1) c.rotationY = (rnd() - 0.5) * 40; // exercises the angle wrap
        if (rnd() < 0.1) c.matchPhase = Math.floor(rnd() * 3);
        if (rnd() < 0.05) { c.isDying = true; c.scale = rnd() * 1.2; }
      }
      if (rnd() < 0.3) effects.spinningCubes = !effects.spinningCubes;
      if (rnd() < 0.2) st.visible = !st.visible;
    };
    for (let f = 0; f < 400; f++) {
      now += 16.7;
      if (f % 25 === 0) { disturb(scope.logicalCubes, scope.starfield, effectsA, rndA); disturb(cubes, stars, effectsB, rndB); }
      animate(); frame();
      expect(view(cubes, stars), `frame ${f}`).toEqual(view(scope.logicalCubes, scope.starfield));
      expect(animator.globalRotationPhase).toBe(scope.globalRotationPhase);
    }
  });
});
