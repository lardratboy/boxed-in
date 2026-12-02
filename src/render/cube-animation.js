/**
 * Per-frame cube animation: cubes ease toward their target position (spinning while they
 * travel, if Spinning Cubes is on), and matched cubes pulse, inflate and shrink. The cube
 * loop of the original animate(), moved verbatim. No three.js; cubes are core/cube.js.
 *
 * @typedef {import('../core/cube.js').LogicalCube} LogicalCube
 */

/** Radians the shared spin phase advances per frame. */
export const ROTATION_SPEED = 0.12;

export class CubeAnimator {
    /** @param {{ spinningCubes: boolean }} effects  read every frame */
    constructor(effects) {
        this.effects = effects;
        /** Spin angle every travelling cube shares, so they turn in step. */
        this.globalRotationPhase = 0;
    }

    /**
     * Advance one frame.
     * @param {LogicalCube[]} cubes @param {number} now  ms timestamp (performance.now)
     */
    step(cubes, now) {
        this.globalRotationPhase += ROTATION_SPEED;
        if (this.globalRotationPhase > Math.PI * 2) this.globalRotationPhase -= Math.PI * 2;

        cubes.forEach(cube => {
            // Subtle scale pulse for matched/dying cubes
            if (cube.matchPhase > 0 || cube.isDying) {
                const flash = Math.sin(now * 0.013) * 0.5 + 0.5; // ~2Hz pulse, 0–1

                if (cube.isDying) {
                    // Shrink while pulsing
                    cube.scale = Math.max(0, cube.scale - 0.08);
                    if (cube.scale > 0.05) {
                        cube.scale *= (0.95 + 0.05 * flash);
                    }
                } else if (cube.matchPhase === 2) {
                    // Inflate — quick puff
                    cube.scale += (1.2 - cube.scale) * 0.3;
                } else {
                    // Phase 1: Subtle pulsing highlight — 0.95 to 1.05
                    cube.scale = 0.95 + 0.1 * flash;
                }
            } else {
                // Position Lerp
                cube.position.lerp(cube.targetPos, 0.12);

                // Flair Rotation logic
                if (this.effects.spinningCubes) {
                    const dist = cube.position.distanceTo(cube.targetPos);
                    if (dist > 0.05) {
                        cube.rotationY = this.globalRotationPhase;
                    } else {
                        // Snap back to 0
                        let r = cube.rotationY;
                        while (r > Math.PI) r -= Math.PI*2; while (r < -Math.PI) r += Math.PI*2;
                        cube.rotationY = r * 0.85;
                    }
                } else {
                    cube.rotationY *= 0.85;
                }
            }
        });
    }
}
