/**
 * The replay bar (buttons, slider, "Move i / n" label, speed) and the move indicator, driven by
 * REPLAY_* events from game/replay.js; plus exporting the log as a download and importing a
 * replay file, from the bar or (since 2.3) the menu. The original DOM code, moved.
 *
 * @typedef {import('../game/replay.js').Replay} Replay
 */
import { EVENTS } from '../game/events.js';

const INDICATOR_MS = 800;

/**
 * @param {import('../game/events.js').Emitter} events
 * @param {Replay} replay
 * @param {{ doc?: Document, schedule?: (fn: () => void, ms: number) => void }} [opts]
 *   tests pass a stand-in document and a manual clock
 */
export function connectReplayBar(events, replay, { doc = document, schedule = (fn, ms) => setTimeout(fn, ms) } = {}) {
    const $ = id => doc.getElementById(id);

    events.on(EVENTS.REPLAY_OPEN, ({ index, last }) => {
        const slider = $('replay-slider');
        slider.min = 0;
        slider.max = last;
        slider.value = index;
        $('replay-bar').classList.add('active');
    });
    events.on(EVENTS.REPLAY_POSITION, ({ index, last }) => {
        $('replay-label').textContent = `Move ${index} / ${last}`;
        $('replay-slider').value = index;
    });
    events.on(EVENTS.REPLAY_HIGHLIGHT, ({ move }) => {
        const indicator = $('replay-move-indicator');
        if (!move) { indicator.classList.remove('active'); return; }
        const face1 = move.c1.plane, face2 = move.c2.plane;
        indicator.textContent = face1 === face2 ? `swap on ${face1}` : `swap ${face1} ↔ ${face2}`;
        indicator.classList.add('active');
        schedule(() => indicator.classList.remove('active'), INDICATOR_MS);
    });
    events.on(EVENTS.REPLAY_AUTOPLAY, ({ playing }) => {
        const btn = $('replay-auto');
        if (btn) btn.textContent = playing ? '⏸' : '⏩';
    });
    events.on(EVENTS.REPLAY_SPEED, ({ coefficient }) => {
        $('replay-speed').textContent = `${coefficient}×`;
    });
    events.on(EVENTS.REPLAY_CLOSE, () => {
        $('replay-bar').classList.remove('active');
        $('replay-move-indicator').classList.remove('active');
    });

    $('replay-start').onclick = () => replay.toStart();
    $('replay-back').onclick = () => replay.stepBack();
    $('replay-fwd').onclick = () => replay.stepForward();
    $('replay-auto').onclick = () => { if (replay.active) replay.toggleAutoPlay(); };
    $('replay-end').onclick = () => replay.toEnd();
    $('replay-speed').onclick = () => replay.cycleSpeed();
    $('replay-play-from').onclick = () => replay.playFromHereButton();
    $('replay-export').onclick = () => exportReplay(replay, doc);
    $('replay-import').onclick = () => importReplay(replay, doc);
    $('replay-exit').onclick = () => replay.close();
    $('replay-slider').addEventListener('input', e => replay.seek(parseInt(e.target.value)));

    // The bar's height (0 while it is hidden) as --replay-bar-height, for what sits above it: on a
    // touch screen its buttons are larger and it can wrap to two or three rows (2.12, tablet.css).
    const view = doc.defaultView;
    if (view?.ResizeObserver) {
        const bar = $('replay-bar');
        new view.ResizeObserver(() => doc.documentElement.style.setProperty('--replay-bar-height', `${bar.offsetHeight}px`)).observe(bar);
    }
}

/**
 * Download the replay shown (or the live log) as boxedin-replay-<time>.json.
 * @param {Replay} replay @param {Document} [doc]
 */
export function exportReplay(replay, doc = document) {
    const data = replay.exportData();
    if (!data) return;
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = `boxedin-replay-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

/**
 * Pick a .json file and replay it from its first move.
 * @param {Replay} replay @param {Document} [doc]
 */
export function importReplay(replay, doc = document) {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = evt => {
            try {
                replay.load(JSON.parse(evt.target.result));
            } catch (err) {
                console.warn('Failed to parse replay file:', err);
            }
        };
        reader.readAsText(file);
    };
    input.click();
}
