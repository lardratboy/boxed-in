import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as THREE from 'three';
import { COLOR_KEYS } from '../../src/config.js';
import { Board } from '../../src/core/board.js';
import { DEFAULT_COLOR_MAP } from '../../src/persistence/colors.js';
import { InstancedCubeRenderer } from '../../src/render/cube-renderer.js';
import { ADDITIVE_BLENDING, LIGHT_SCALE, SHADOW_RADIUS, useLegacyOutput } from '../../src/render/legacy-look.js';
import { ParticlePool } from '../../src/render/particles.js';
import { addLights, fitCameraToBoard } from '../../src/render/scene.js';
import { createEnhancedStarfield } from '../../src/render/starfield.js';
import { Picker } from '../../src/ui/input.js';

/**
 * Step 2.10 moved the game from three.js r128 to the current release. These tests pin what keeps
 * build 0.9's picture (render/legacy-look.js) and its picking on the new three. The pixels
 * themselves are checked in the browser (tests/e2e/render-parity.spec.js).
 */

describe('three.js is the current release', () => {
  it('is no longer r128', () => {
    expect(Number(THREE.REVISION)).toBeGreaterThanOrEqual(187);
  });
});

describe('0.9 look on the current three.js', () => {
  it('reads hex colors as they are, with no color management', () => {
    expect(THREE.ColorManagement.enabled).toBe(false);
    const c = new THREE.Color(0xff8000);
    expect([c.r, c.g, c.b]).toEqual([1, 128 / 255, 0]); // r152+ would linearize 128/255 to about 0.216
  });

  it('outputs colors unconverted, with the closest shadow filter to r128\'s soft one', () => {
    const renderer = { shadowMap: { type: THREE.PCFSoftShadowMap }, outputColorSpace: THREE.SRGBColorSpace };
    useLegacyOutput(renderer);
    expect(renderer.outputColorSpace).toBe(THREE.LinearSRGBColorSpace);
    expect(renderer.shadowMap.type).toBe(THREE.PCFShadowMap); // PCFSoftShadowMap was removed in r186
  });

  it('lights the scene with 0.9\'s intensities in r128\'s units', () => {
    const { ambientLight, mainLight, fillLight, rimLight } = addLights(new THREE.Scene());
    expect(LIGHT_SCALE).toBe(Math.PI);
    expect([ambientLight, mainLight, fillLight, rimLight].map((l) => l.intensity / LIGHT_SCALE))
      .toEqual([0.4, 0.7, 0.3, 0.15]);
    expect(mainLight.shadow.radius).toBe(SHADOW_RADIUS);
  });

  it('blends stars, particles and the match flash the way r128\'s AdditiveBlending did', () => {
    const scene = new THREE.Scene();
    const cubes = new InstancedCubeRenderer(scene, {
      colorKeys: () => COLOR_KEYS.slice(0, 6), getColor: (k) => DEFAULT_COLOR_MAP[k], effects: { matchFlash: true },
      createTexture: () => new THREE.Texture(),
    });
    const materials = [
      ...createEnhancedStarfield({ texture: new THREE.Texture() }).children.map((p) => p.material),
      new ParticlePool(scene).material,
      cubes.flashMesh.material,
    ];
    for (const m of materials) {
      // blendFunc(SRC_ALPHA, ONE) for color and alpha: r178+'s AdditiveBlending adds alpha at weight ONE.
      expect([m.blending, m.blendEquation, m.blendSrc, m.blendDst, m.blendSrcAlpha, m.blendDstAlpha, m.premultipliedAlpha])
        .toEqual([THREE.CustomBlending, THREE.AddEquation, THREE.SrcAlphaFactor, THREE.OneFactor,
          THREE.SrcAlphaFactor, THREE.OneFactor, false]);
      expect(ADDITIVE_BLENDING.blending).toBe(THREE.CustomBlending);
    }
  });
});

describe('cubes, particles and stars are bounded as r128 bounded them: not at all', () => {
  // three r151+ gives each InstancedMesh a bounding sphere of its instances, computed once and kept,
  // which culls it, skips raycasts that miss it and sorts it among transparent meshes (Glass cubes).
  // r128 tested every instance, and sorted every cube mesh by its origin, so in creation order.
  const W = 1280, H = 720;
  let saved;
  beforeAll(() => { saved = globalThis.window; globalThis.window = { innerWidth: W, innerHeight: H }; });
  afterAll(() => { globalThis.window = saved; });

  function setup() {
    const board = new Board({ colorKeys: COLOR_KEYS.slice(0, 6), minMatchSize: 3 });
    board.reset(5);
    const renderer = new InstancedCubeRenderer(new THREE.Scene(), {
      colorKeys: () => COLOR_KEYS.slice(0, 6), getColor: (k) => DEFAULT_COLOR_MAP[k], effects: { matchFlash: true },
      createTexture: () => new THREE.Texture(),
    });
    const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 200);
    fitCameraToBoard(camera, W, H);
    camera.updateProjectionMatrix();
    return { board, renderer, camera, picker: new Picker(camera, renderer) };
  }
  /** Click where the cube's center is on screen. */
  function clickOn(picker, camera, cube) {
    const p = new THREE.Vector3(cube.position.x, cube.position.y, cube.position.z).project(camera);
    return picker.pick((p.x + 1) / 2 * W, (1 - p.y) / 2 * H).cube;
  }

  it('keeps every cube mesh endless and at its origin, frame after frame and after a rebuild', () => {
    const { board, renderer } = setup();
    const bounds = () => [renderer.flashMesh, ...Object.values(renderer.meshes)]
      .map((m) => [m.boundingSphere.center.toArray(), m.boundingSphere.radius]);
    const endless = Array(7).fill([[0, 0, 0], Infinity]);
    renderer.render(board.cubes);
    expect(bounds()).toEqual(endless);
    // Particles and stars sort by the origin too, so Glass cubes draw over the particles behind them.
    const points = [new ParticlePool(new THREE.Scene()).points,
      ...createEnhancedStarfield({ texture: new THREE.Texture() }).children];
    expect(points.map((p) => [p.geometry.boundingSphere.center.toArray(), p.geometry.boundingSphere.radius]))
      .toEqual(Array(4).fill([[0, 0, 0], Infinity]));
    board.cubes.forEach((c) => { c.position.x += 3; });
    renderer.render(board.cubes);
    renderer.updateTextures(true);
    renderer.render(board.cubes);
    expect(bounds()).toEqual(endless);
  });

  it('finds a cube after it slides to the far side of the board', () => {
    const { board, renderer, camera, picker } = setup();
    const [near, far] = [board.cubes[0], board.cubes[board.cubes.length - 1]];
    const cube = { ...near, position: { ...near.position }, colorKey: 'red', isSelected: false, matchPhase: 0, isDying: false };
    renderer.render([cube]);
    expect(clickOn(picker, camera, cube)).toBe(cube);
    Object.assign(cube.position, far.position); // e.g. a refill sliding in, or a swap across the board
    renderer.render([cube]);
    expect(clickOn(picker, camera, cube)).toBe(cube);
  });

  it('finds every cube of every color, frame after frame, as the board moves', () => {
    const { board, renderer, camera, picker } = setup();
    const cubes = board.cubes;
    const homes = cubes.map((c) => ({ ...c.position }));
    for (let shift = 0; shift < 5; shift++) {
      cubes.forEach((c, i) => Object.assign(c.position, homes[(i * 7 + shift * 11) % homes.length]));
      renderer.render(cubes);
      for (const c of cubes) expect(clickOn(picker, camera, c)).toBe(c);
    }
  });
});
