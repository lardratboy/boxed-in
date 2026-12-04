/**
 * Keyboard shortcuts: D toggles the debug bar, R enters or leaves replay, and while
 * replaying: ← step back, → play the next move, Home / End jump, Space auto-play,
 * Escape leave. Keys typed into a form field are ignored. The original handler, except that
 * since 2.14 Escape first closes the panel on top, if one is open (ui/escape.js), and only
 * leaves replay when none is.
 */

/**
 * @param {{ debug: { toggle(): void }, replay: import('../game/replay.js').Replay,
 *           closePanel?: () => boolean }} deps  closePanel closes the panel on top, and says whether one was open
 */
export function connectKeyboard({ debug, replay, closePanel = () => false }) {
    window.addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'Escape' && closePanel()) return;
        if (e.key === 'd' || e.key === 'D') debug.toggle();
        if (e.key === 'r' || e.key === 'R') replay.toggle();
        if (replay.active) {
            if (e.key === 'ArrowLeft') { e.preventDefault(); replay.stepBack(); }
            if (e.key === 'ArrowRight') { e.preventDefault(); replay.stepForward(); }
            if (e.key === 'Home') { e.preventDefault(); replay.toStart(); }
            if (e.key === 'End') { e.preventDefault(); replay.toEnd(); }
            if (e.key === ' ') { e.preventDefault(); replay.toggleAutoPlay(); }
            if (e.key === 'Escape') replay.exit();
        }
    });
}
