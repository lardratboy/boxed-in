/**
 * The background starfield: three layers of textured points at different depths, sizes,
 * tints and drift speeds. The original generator, moved verbatim. Randomness is
 * cosmetic (Math.random by default), never the game RNG.
 *
 * Since 2.8 the three layers' tints can change (the Starfield rewards, core/rewards.js):
 * recolorStarfield() repaints the stars in place, each keeping its own shade.
 */
import * as THREE from 'three';
import { ADDITIVE_BLENDING, unbounded } from './legacy-look.js';
import { CLASSIC_STARS } from '../core/rewards.js';

/** A soft round dot for star sprites. @param {Document} [doc] */
export function createStarTexture(doc = document) {
    const canvas = doc.createElement('canvas');
    canvas.width = 32; canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.2, 'rgba(255, 255, 255, 0.8)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(canvas);
}

/**
 * @param {{ random?: () => number, texture?: THREE.Texture, tints?: number[] }} [opts]
 *   tints: the three layers' colors, far to near (default: Classic, 0.9's)
 * @returns {THREE.Group} one THREE.Points per layer, each with userData.speed and userData.shades
 *   (each star's lightness offset, for recolorStarfield); the group's userData.tints are the tints in use
 */
export function createEnhancedStarfield({ random = Math.random, texture = createStarTexture(), tints = CLASSIC_STARS } = {}) {
    const group = new THREE.Group();
    group.userData.tints = [...tints];
    const layers = [
        { count: 1200, baseSize: 1.0, sizeVar: 1.5, speed: 0.00015, radius: 55, color: tints[0] },
        { count: 600, baseSize: 2.0, sizeVar: 2.5, speed: 0.0003, radius: 45, color: tints[1] },
        { count: 150, baseSize: 3.5, sizeVar: 4.0, speed: 0.0005, radius: 35, color: tints[2] }
    ];
    const vertexShader = `
        attribute float size; attribute vec3 customColor; varying vec3 vColor;
        void main() { vColor = customColor; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * (300.0 / -mvPosition.z); gl_Position = projectionMatrix * mvPosition; }
    `;
    const fragmentShader = `
        uniform sampler2D uTexture; varying vec3 vColor;
        void main() { vec4 texColor = texture2D(uTexture, gl_PointCoord); gl_FragColor = vec4(vColor, 1.0) * texColor; gl_FragColor.rgb *= gl_FragColor.a; }
    `;
    layers.forEach(layer => {
        const geo = new THREE.BufferGeometry();
        const positions = [], colors = [], sizes = [], shades = [];
        for (let i = 0; i < layer.count; i++) {
            const r = layer.radius + random() * 25, theta = random() * Math.PI * 2, phi = Math.acos(2 * random() - 1);
            positions.push(r * Math.sin(phi) * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi));
            const c = new THREE.Color(layer.color);
            const shade = (random() - 0.5) * 0.2;
            shades.push(shade);
            c.offsetHSL(0, 0, shade);
            colors.push(c.r, c.g, c.b);
            sizes.push(layer.baseSize + random() * layer.sizeVar);
        }
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('customColor', new THREE.Float32BufferAttribute(colors, 3));
        geo.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));
        const mat = new THREE.ShaderMaterial({ uniforms: { uTexture: { value: texture } }, vertexShader, fragmentShader, transparent: true, ...ADDITIVE_BLENDING, depthWrite: false });
        const points = unbounded(new THREE.Points(geo, mat));
        points.userData = { speed: layer.speed, shades };
        group.add(points);
    });
    return group;
}

/**
 * Repaint the stars in new layer tints (2.8), keeping each star's position, size and shade.
 * @param {THREE.Group} starfield @param {number[]} tints  far to near
 */
export function recolorStarfield(starfield, tints) {
    starfield.userData.tints = [...tints];
    starfield.children.forEach((layer, i) => {
        const attr = layer.geometry.getAttribute('customColor');
        layer.userData.shades.forEach((shade, j) => {
            const c = new THREE.Color(tints[i]);
            c.offsetHSL(0, 0, shade);
            attr.setXYZ(j, c.r, c.g, c.b);
        });
        attr.needsUpdate = true;
    });
}

/** Drift each layer by its speed; one frame. @param {THREE.Group} starfield */
export function rotateStarfield(starfield) {
    starfield.children.forEach(l => { l.rotation.y += (l.userData.speed || 0.0003); l.rotation.x += (l.userData.speed||0)*0.3; });
}
