/**
 * The frame loop: animate the cubes, draw them, update particles, turn the starfield, render.
 * The original animate(), with its globals passed in.
 */
import { rotateStarfield } from './starfield.js';

/**
 * @param {{ cubes: () => import('../core/cube.js').LogicalCube[],
 *           animator: import('./cube-animation.js').CubeAnimator,
 *           cubeRenderer: import('./cube-renderer.js').InstancedCubeRenderer,
 *           particles: import('./particles.js').ParticlePool,
 *           starfield: import('three').Points,
 *           renderer: import('three').WebGLRenderer, scene: import('three').Scene,
 *           camera: import('three').Camera }} deps
 *   cubes is read every frame, as restoring a snapshot replaces the board's cube list
 */
export function startRenderLoop({ cubes, animator, cubeRenderer, particles, starfield, renderer, scene, camera }) {
    function animate() {
        requestAnimationFrame(animate);
        // Update Logical Cubes
        animator.step(cubes(), performance.now());
        // Render Instanced Meshes
        cubeRenderer.render(cubes());
        // Particles & Starfield
        particles.update();
        if (starfield.visible) rotateStarfield(starfield);
        renderer.render(scene, camera);
    }
    animate();
}
