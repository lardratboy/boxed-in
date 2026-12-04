/**
 * Cube-pop particles: a fixed pool of points (structure of arrays, ring-buffer reuse)
 * drawn as one THREE.Points. The original ParticlePool, moved verbatim with its globals
 * injected. Randomness is cosmetic (Math.random by default), never the game RNG.
 */
import * as THREE from 'three';
import { ADDITIVE_BLENDING, unbounded } from './legacy-look.js';
import { EVENTS } from '../game/events.js';

/** Particles per pop, by the Effects panel's density setting. */
const DENSITY_COUNTS = { low: 5, normal: 12, high: 22 };

export class ParticlePool {
    /**
     * @param {THREE.Scene} scene
     * @param {number} [maxParticles]
     * @param {{ effects?: { particleDensity: string, motionReduced?: boolean }, random?: () => number }} [opts]
     *   effects is read on every explode, so the Effects panel takes effect at once; while motion
     *   is reduced (2.11) explode makes no particles
     */
    constructor(scene, maxParticles = 800, { effects = { particleDensity: 'normal' }, random = Math.random } = {}) {
        this.maxParticles = maxParticles;
        this.scene = scene;
        this.effects = effects;
        this.random = random;
        this.activeCount = 0;

        // Structure of Arrays (SoA) for better memory locality
        this.positions = new Float32Array(maxParticles * 3);
        this.velocities = new Float32Array(maxParticles * 3);
        this.colors = new Float32Array(maxParticles * 3);
        this.lifes = new Float32Array(maxParticles);

        // Active indices tracking
        this.activeIndices = new Int16Array(maxParticles);
        this.activeCount = 0;

        // Geometry
        this.geometry = new THREE.BufferGeometry();
        this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

        // Material
        this.material = new THREE.PointsMaterial({
            size: 0.15,
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            ...ADDITIVE_BLENDING,
            depthWrite: false
        });

        this.points = unbounded(new THREE.Points(this.geometry, this.material));
        this.points.frustumCulled = false;
        scene.add(this.points);

        // Initialize pool indices
        this.nextFree = 0; // Simple ring buffer approach for spawning
    }

    spawn(pos, colorHex) {
        const color = new THREE.Color(colorHex);

        // Find a free slot (simple ring buffer overwrite if full)
        const idx = this.nextFree;
        this.nextFree = (this.nextFree + 1) % this.maxParticles;

        // If this slot was inactive, add it to active list
        if (this.lifes[idx] <= 0) {
            this.activeIndices[this.activeCount] = idx;
            this.activeCount++;
        }

        // Reset particle data
        this.positions[idx * 3] = pos.x;
        this.positions[idx * 3 + 1] = pos.y;
        this.positions[idx * 3 + 2] = pos.z;

        this.velocities[idx * 3] = (this.random() - 0.5) * 0.25;
        this.velocities[idx * 3 + 1] = (this.random() - 0.5) * 0.25;
        this.velocities[idx * 3 + 2] = (this.random() - 0.5) * 0.25;

        this.colors[idx * 3] = color.r;
        this.colors[idx * 3 + 1] = color.g;
        this.colors[idx * 3 + 2] = color.b;

        this.lifes[idx] = 1.0;
    }

    explode(pos, colorHex, densityOverride) {
        if (this.effects.motionReduced) return;
        const count = densityOverride || DENSITY_COUNTS[this.effects.particleDensity] || 12;
        for (let i = 0; i < count; i++) {
            this.spawn(pos, colorHex);
        }
    }

    /** Advance one frame: move, apply gravity, age, and drop dead particles. */
    update() {
        if (this.activeCount === 0) {
            this.points.visible = false;
            return;
        }
        this.points.visible = true;

        let newActiveCount = 0;

        // Iterate only through active particles
        for (let i = 0; i < this.activeCount; i++) {
            const idx = this.activeIndices[i];

            if (this.lifes[idx] > 0) {
                // Update physics
                this.positions[idx * 3] += this.velocities[idx * 3];
                this.positions[idx * 3 + 1] += this.velocities[idx * 3 + 1];
                this.positions[idx * 3 + 2] += this.velocities[idx * 3 + 2];
                this.velocities[idx * 3 + 1] -= 0.003; // Gravity

                this.lifes[idx] -= 0.025;

                // Keep in active list
                this.activeIndices[newActiveCount] = idx;
                newActiveCount++;
            } else {
                // Move far away to hide
                this.positions[idx * 3] = 9999;
            }
        }

        this.activeCount = newActiveCount;
        this.geometry.attributes.position.needsUpdate = true;
        this.geometry.attributes.color.needsUpdate = true;
    }
}

/**
 * Burst particles from every cube that pops (turn event CUBE_POP), in the color its cubes are
 * drawn in (the cube renderer's, so they match after the Colors panel applies a change).
 * @param {import('../game/events.js').Emitter} events @param {ParticlePool} particles
 * @param {{ colorOf: (colorKey: string) => number }} palette  the cube renderer
 */
export function connectParticles(events, particles, palette) {
    events.on(EVENTS.CUBE_POP, ({ cube }) => particles.explode(cube.position, palette.colorOf(cube.colorKey)));
}
