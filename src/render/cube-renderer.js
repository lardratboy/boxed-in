/**
 * Draws the cubes: one InstancedMesh per color (textured with its letter or number), an
 * additive flash overlay on matched cubes, and the selection cursor. Also maps a raycast
 * hit back to its cube. The original InstancedCubeRenderer and createColorTexture,
 * moved verbatim with their globals injected.
 *
 * @typedef {import('../core/cube.js').LogicalCube} LogicalCube
 */
import * as THREE from 'three';
import { ADDITIVE_BLENDING, unbounded } from './legacy-look.js';
import { COLOR_LETTERS, COLOR_NUMBERS, SELECTED_SCALE } from '../config.js';

/**
 * Each Cube Style reward's material (2.8, core/rewards.js), given the cube face texture.
 * Classic is 0.9's. An unknown style draws as Classic.
 * @type {Record<string, (map: THREE.Texture) => THREE.Material>}
 */
export const CUBE_MATERIALS = {
    classic: (map) => new THREE.MeshPhongMaterial({ map, shininess: 100 }),
    matte: (map) => new THREE.MeshLambertMaterial({ map }),
    glossy: (map) => new THREE.MeshPhongMaterial({ map, shininess: 300, specular: 0x777777 }),
    glass: (map) => new THREE.MeshPhongMaterial({ map, shininess: 160, specular: 0x555555, transparent: true, opacity: 0.72 }),
};

/**
 * A cube face texture: the color, a light border and the color's symbol.
 * @param {string} colorKey @param {number} hexColor @param {boolean} [useNumbers]
 * @param {Document} [doc]
 */
export function createColorTexture(colorKey, hexColor, useNumbers = false, doc = document) {
    const canvas = doc.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#' + hexColor.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 18;
    ctx.strokeRect(2, 2, 124, 124);
    const sym = useNumbers ? COLOR_NUMBERS[colorKey] : COLOR_LETTERS[colorKey];
    ctx.font = 'bold 80px Orbitron, Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#000'; ctx.lineWidth = 6;
    ctx.strokeText(sym, 64, 66);
    ctx.fillStyle = '#fff'; ctx.fillText(sym, 64, 66);
    return new THREE.CanvasTexture(canvas);
}

export class InstancedCubeRenderer {
    /**
     * @param {THREE.Scene} scene
     * @param {{ colorKeys: () => string[], getColor: (key: string) => number,
     *           effects: { matchFlash: boolean, motionReduced?: boolean }, now?: () => number,
     *           createTexture?: typeof createColorTexture, cubeStyle?: () => string }} deps
     *   colorKeys: the colors in play (read when textures are rebuilt and every frame);
     *   getColor: a color's current hex; effects: read every frame; now: ms clock for pulses;
     *   cubeStyle: the Cube Style in use (CUBE_MATERIALS), read when textures are rebuilt.
     *   While effects.motionReduced (2.11) the match flash and the cursor glow hold steady at the
     *   middle of their pulse.
     */
    constructor(scene, { colorKeys, getColor, effects, now = () => performance.now(), createTexture = createColorTexture,
        cubeStyle = () => 'classic' }) {
        this.colorKeys = colorKeys;
        this.cubeStyle = cubeStyle;
        this.getColor = getColor;
        this.effects = effects;
        this.now = now;
        this.createTexture = createTexture;
        this.scene = scene;
        this.meshes = {}; // Map<colorKey, InstancedMesh>
        this.geometry = new THREE.BoxGeometry(1, 1, 1);
        this.dummy = new THREE.Object3D();
        this.maxInstances = 150; // Safety buffer
        this.instanceLookup = {}; // Map<colorKey, Map<instanceId, LogicalCube>>
        /** @type {Record<string, number>} the hex each color's cubes are drawn in (set by updateTextures) */
        this.shownColors = {};

        // Selection Cursor (Single mesh)
        const edges = new THREE.EdgesGeometry(this.geometry);
        this.cursor = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x00ffff, linewidth: 2, transparent: true, opacity: 0.8 }));
        this.cursor.visible = false;

        // Add a glow mesh inside cursor
        const glowGeo = new THREE.BoxGeometry(1.05, 1.05, 1.05);
        const glowMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.2, depthWrite: false });
        this.cursorGlow = new THREE.Mesh(glowGeo, glowMat);
        this.cursor.add(this.cursorGlow);

        this.scene.add(this.cursor);

        // Flash overlay for matched cubes — additive white glow
        const flashMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.35,
            ...ADDITIVE_BLENDING,
            depthWrite: false
        });
        this.flashMesh = unbounded(new THREE.InstancedMesh(this.geometry, flashMat, this.maxInstances));
        this.flashMesh.frustumCulled = false;
        this.flashMesh.renderOrder = 1; // Render after regular cubes
        this.scene.add(this.flashMesh);

        this.updateTextures(false);
    }

    /** The hex the cubes of color `key` are drawn in now. @param {string} key */
    colorOf(key) { return this.shownColors[key]; }

    /** Rebuild one mesh per color in play (after a change of colors, symbols, color count or cube style). */
    updateTextures(useNumbers) {
        // Clear existing meshes
        Object.values(this.meshes).forEach(mesh => this.scene.remove(mesh));
        this.meshes = {};

        // Create new meshes for current active colors
        this.colorKeys().forEach(key => {
            this.shownColors[key] = this.getColor(key);
            const tex = this.createTexture(key, this.shownColors[key], useNumbers);
            const mat = (CUBE_MATERIALS[this.cubeStyle()] ?? CUBE_MATERIALS.classic)(tex);
            const mesh = unbounded(new THREE.InstancedMesh(this.geometry, mat, this.maxInstances));
            mesh.userData = { colorKey: key }; // Identifier for raycasting
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            this.meshes[key] = mesh;
        });
    }

    /** Write this frame's instance matrices, flash overlay and cursor. @param {LogicalCube[]} logicalCubes */
    render(logicalCubes) {
        // Reset counts
        Object.values(this.meshes).forEach(mesh => mesh.count = 0);
        this.instanceLookup = {}; // Reset lookup map

        this.colorKeys().forEach(k => this.instanceLookup[k] = {});

        logicalCubes.forEach(cube => {
            if (cube.isDying && cube.scale <= 0.05) return; // Skip invisible

            const mesh = this.meshes[cube.colorKey];
            if (!mesh) return; // Should not happen unless color removed mid-game

            const idx = mesh.count;

            this.dummy.position.copy(cube.position);
            this.dummy.rotation.set(0, cube.rotationY, 0);
            this.dummy.scale.setScalar(cube.scale);
            this.dummy.updateMatrix();

            mesh.setMatrixAt(idx, this.dummy.matrix);

            // Map visual instance back to logical cube for raycasting
            this.instanceLookup[cube.colorKey][idx] = cube;

            mesh.count++;
        });

        Object.values(this.meshes).forEach(mesh => {
            mesh.instanceMatrix.needsUpdate = true;
        });

        // Flash overlay for matched/dying cubes
        this.flashMesh.count = 0;
        if (this.effects.matchFlash) {
            const flashPulse = this.effects.motionReduced ? 0.5 : Math.sin(this.now() * 0.013) * 0.5 + 0.5; // ~2Hz
            this.flashMesh.material.opacity = 0.15 + 0.25 * flashPulse;

            logicalCubes.forEach(cube => {
                if ((cube.matchPhase > 0 || cube.isDying) && cube.scale > 0.05) {
                    const fi = this.flashMesh.count;
                    this.dummy.position.copy(cube.position);
                    this.dummy.rotation.set(0, cube.rotationY, 0);
                    this.dummy.scale.setScalar(cube.scale * 1.02); // Slightly larger
                    this.dummy.updateMatrix();
                    this.flashMesh.setMatrixAt(fi, this.dummy.matrix);
                    this.flashMesh.count++;
                }
            });
            if (this.flashMesh.count > 0) this.flashMesh.instanceMatrix.needsUpdate = true;
        }

        // Update cursor
        const selected = logicalCubes.find(c => c.isSelected);
        if (selected) {
            this.cursor.visible = true;
            this.cursor.position.copy(selected.position);
            // Pulse effect
            const pulse = 0.4 + 0.3 * (this.effects.motionReduced ? 0 : Math.sin(this.now() * 0.008));
            this.cursorGlow.material.opacity = pulse;
            this.cursor.scale.setScalar(SELECTED_SCALE); // Match logic
        } else {
            this.cursor.visible = false;
        }
    }

    /** The cube a raycast hit on one of getInteractableMeshes() belongs to, if any. */
    getCubeFromIntersect(intersect) {
        const colorKey = intersect.object.userData.colorKey;
        const instanceId = intersect.instanceId;
        if (this.instanceLookup[colorKey]) {
            return this.instanceLookup[colorKey][instanceId];
        }
        return null;
    }

    getInteractableMeshes() {
        return Object.values(this.meshes);
    }
}
