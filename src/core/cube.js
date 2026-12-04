/**
 * The board's cubes: logical grid state plus the transform state the renderer reads.
 * Pure data, no meshes.
 */

/**
 * Minimal 3D vector for cube positions. Implements only what the game uses, with the
 * same arithmetic as THREE.Vector3 (r128's, and since 2.10 the current release's; board.test.js
 * checks it), so core/ needs no three.js. three.js consumers (e.g. Object3D.position.copy(v))
 * only read .x/.y/.z, so they accept it.
 */
export class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    clone() { return new Vec3(this.x, this.y, this.z); }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    /** Move toward v by fraction alpha (as THREE.Vector3.lerp). */
    lerp(v, alpha) {
        this.x += (v.x - this.x) * alpha;
        this.y += (v.y - this.y) * alpha;
        this.z += (v.z - this.z) * alpha;
        return this;
    }
    distanceTo(v) {
        const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
}

/**
 * One cube. Grid coordinates follow the face table in CLAUDE.md; `targetPos` is where it
 * is heading in world space and `position` is where it is drawn this frame.
 */
export class LogicalCube {
    /**
     * @param {number} gridX @param {number} gridY @param {number} gridZ
     * @param {'left'|'right'|'floor'} plane @param {string} colorKey
     * @param {{ x: number, y: number, z: number }} targetPos  copied, not kept
     */
    constructor(gridX, gridY, gridZ, plane, colorKey, targetPos) {
        this.gridX = gridX;
        this.gridY = gridY;
        this.gridZ = gridZ;
        this.plane = plane;
        this.colorKey = colorKey;

        // Transform state
        this.position = new Vec3().copy(targetPos);
        this.targetPos = new Vec3().copy(targetPos);
        this.rotationY = 0;
        this.scale = 1.0;
        this.isSelected = false;
        this.isDying = false;
        this.matchPhase = 0; // 0=none, 1=highlight, 2=inflate, 3=popping
        this.matchTime = 0;  // timestamp when phase started
    }
}
