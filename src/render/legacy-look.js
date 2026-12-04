/**
 * Build 0.9's look on the current three.js (2.10). The game was drawn with three.js r128;
 * these settings undo what later releases changed in how the same scene is drawn, so the
 * upgrade leaves the picture as it was. Every render module that makes colors, lights or
 * additive materials imports this module, so its global setting is in place first.
 */
import * as THREE from 'three';

// r152 turned color management on: hex colors are read as sRGB and converted to linear, and
// the output is converted back. r128 used hex values as they are, with no conversion either way.
THREE.ColorManagement.enabled = false;

/**
 * r155 dropped the factor of π that r128 put into every light ("legacy lights", removed in
 * r165). Ambient and directional intensities times this give r128's brightness.
 */
export const LIGHT_SCALE = Math.PI;

/**
 * r128's AdditiveBlending: blendFunc(SRC_ALPHA, ONE) for color and alpha alike. Since r178 three's
 * AdditiveBlending adds alpha at full weight (ONE, ONE), which makes stars and particles more
 * opaque on the transparent canvas and darkens the page behind their soft edges.
 * Spread into a material's parameters in place of `blending: THREE.AdditiveBlending`.
 */
export const ADDITIVE_BLENDING = Object.freeze({
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.SrcAlphaFactor,
    blendDstAlpha: THREE.OneFactor,
});

/**
 * Bound an object the way r128 did: not at all. Our cube meshes, particles and stars all sit at the
 * world origin. r128 sorted transparent objects by their position, so by creation order here, and
 * raycast every instance of an InstancedMesh. Since r151 three sorts by the center of a bounding
 * sphere computed the first time the object is drawn and kept (an InstancedMesh gets one around its
 * instances, which it also uses to cull the mesh and to skip raycasts that miss it). Ours move every
 * frame, so the spheres go stale: a click on a cube outside its mesh's sphere found nothing, and
 * Glass cubes were drawn in another order among themselves and with the particles.
 * An endless sphere at the origin gives r128's behavior: never culled, every instance tested,
 * and sorted by the origin as before.
 * @template {THREE.InstancedMesh|THREE.Points} T @param {T} object @returns {T}
 */
export function unbounded(object) {
    const sphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    if (object.isInstancedMesh) object.boundingSphere = sphere;
    else object.geometry.boundingSphere = sphere;
    return object;
}

/**
 * The key light's shadow blur, in shadow-map texels. r186 removed PCFSoftShadowMap, which 0.9 used;
 * that filter ignored `shadow.radius` (0.9 set 2, to no effect). PCFShadowMap reads it: 1.5 comes
 * closest to r128's soft shadows (render frames compared at radius 1, 1.25, 1.5, 1.75, 2 and 3).
 */
export const SHADOW_RADIUS = 1.5;

/**
 * Configure a renderer like r128's: no conversion of the output (r152 made sRGB the default),
 * and the closest shadow filter to r128's PCFSoftShadowMap, which r186 removed.
 * @param {THREE.WebGLRenderer} renderer
 */
export function useLegacyOutput(renderer) {
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.shadowMap.type = THREE.PCFShadowMap;
}
