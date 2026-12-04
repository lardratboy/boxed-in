/**
 * The personal-record celebration (2.7): when a move beats records worth celebrating
 * (persistence/progress.js), a "NEW RECORD" card pops in under the HUD, one line per record
 * with how much it beat it by, and the New Record fanfare plays. Modeled on the combo teaser
 * ("new record +N"), which still shows during the chain.
 *
 * It stays RECORDS.showMs in real time (not scaled by gameSpeed, like the toasts), and a new
 * celebration replaces one still showing. Settings › Effects › Text Popups off hides the card;
 * the sound has its own toggle. While motion is reduced (2.11) the card fades in and out without
 * scaling.
 */
import { RECORDS } from '../config.js';
import { el } from './dom.js';
import { fadeInPlace } from './motion.js';

/** px left free between the combo teaser and the card, for the chain score flash (ui/hud.js). */
const FLASH_ROOM = 22;

/** How each record is named and shown. */
export const RECORD_DISPLAY = {
    bestMovePoints: { name: 'Best move', value: (v) => `${v.toLocaleString()} pts` },
    maxCombo: { name: 'Best combo', value: (v) => `×${v}` },
    bestMoveCubes: { name: 'Most cubes', value: (v) => `${v.toLocaleString()} cubes` },
};

export class RecordCelebration {
    /**
     * @param {{ effects: { textPopups: boolean, motionReduced?: boolean }, sound: { record(): void } }} deps
     */
    constructor({ effects, sound }) {
        this.effects = effects;
        this.sound = sound;
        /** @type {HTMLElement|null} */
        this.card = null;
    }

    /** @param {import('../persistence/progress.js').BeatenRecord[]} records */
    show(records) {
        this.sound.record();
        if (!this.effects.textPopups) return;
        this.card?.remove();
        const rows = records.map(({ key, value, previous }) => {
            const d = RECORD_DISPLAY[key];
            return el('div', { className: 'record-row' }, [
                el('span', { className: 'record-name', text: d.name }),
                el('span', { className: 'record-value', text: d.value(value) }),
                el('span', { className: 'record-gain', text: `+${(value - previous).toLocaleString()}` }),
            ]);
        });
        const card = el('div', { className: 'record-flash' }, [
            el('div', { className: 'record-title', text: records.length > 1 ? '🏆 NEW RECORDS' : '🏆 NEW RECORD' }),
            ...rows,
        ]);
        this.card = card;
        // Placed under the teaser rather than in the HUD's flow, so it stays put when the chain
        // score flash above it leaves.
        const teaser = document.getElementById('combo-teaser');
        card.style.top = `${teaser.offsetTop + teaser.offsetHeight + FLASH_ROOM}px`;
        document.getElementById('ui-layer').appendChild(card);
        const at = (scale) => `translateX(-50%) scale(${scale})`;
        const frames = [
            { opacity: 0, transform: at(0.6), offset: 0 },
            { opacity: 1, transform: at(1.1), offset: 0.06 },
            { opacity: 1, transform: at(1), offset: 0.12 },
            { opacity: 1, transform: at(1), offset: 0.85 },
            { opacity: 0, transform: at(0.95), offset: 1 },
        ];
        card.animate(this.effects.motionReduced ? fadeInPlace(frames, at(1)) : frames, { duration: RECORDS.showMs, easing: 'ease-out', fill: 'forwards' }).onfinish = () => {
            card.remove();
            if (this.card === card) this.card = null;
        };
    }
}
