/**
 * Keyboard shortcuts: D toggles the debug bar, R enters or leaves replay, and while
 * replaying: ← step back, → play the next move, Home / End jump, Space auto-play,
 * Escape leave. Keys typed into a form field are ignored. The original handler.
 */

/**
 * @param {{ debug: { toggle(): void },
 *           replay: { isActive(): boolean, toggle(): void, stepBack(): void, stepForward(): void,
 *                     toStart(): void, toEnd(): void, toggleAutoPlay(): void, exit(): void } }} deps
 */
export function connectKeyboard({ debug, replay }) {
    window.addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'd' || e.key === 'D') debug.toggle();
        if (e.key === 'r' || e.key === 'R') replay.toggle();
        if (replay.isActive()) {
            if (e.key === 'ArrowLeft') { e.preventDefault(); replay.stepBack(); }
            if (e.key === 'ArrowRight') { e.preventDefault(); replay.stepForward(); }
            if (e.key === 'Home') { e.preventDefault(); replay.toStart(); }
            if (e.key === 'End') { e.preventDefault(); replay.toEnd(); }
            if (e.key === ' ') { e.preventDefault(); replay.toggleAutoPlay(); }
            if (e.key === 'Escape') replay.exit();
        }
    });
}
