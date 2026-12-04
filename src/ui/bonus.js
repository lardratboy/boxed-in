/**
 * Bonus popups ("BOXED IN! +500"): tilted, staggered in 8 vertical slots, leaving in turn
 * to the left, right and top. The original showBonus, moved verbatim. The tilt uses
 * Math.random (cosmetic), never the game RNG. While motion is reduced (2.11) a popup fades in
 * and out in its slot, untilted.
 */
import { EVENTS } from '../game/events.js';
import { fadeInPlace } from './motion.js';

const BONUS_SLOTS = 8;
const BONUS_SLOT_OFFSET = 6; // vh per slot

/** Popup text and CSS class for each bonus type (core/scoring.js). */
export const BONUS_DISPLAY = {
    boxedIn:      b => [`BOXED IN! +${b.points}`, 'boxed-in'],
    tripleThreat: b => [`TRIPLE THREAT! +${b.points}`, 'triple-threat'],
    smartMove:    b => [`SMART MOVE! +${b.points}`, 'smart-move'],
    lineClear:    b => [b.count > 1 ? `${b.count}x LINE CLEAR! +${b.points}` : `LINE CLEAR! +${b.points}`, 'line-clear'],
    panelClear:   () => ['PANEL CLEAR! 💎', 'panel-clear'],
};

export class BonusPopups {
    /**
     * @param {{ state: { gameSpeed: number }, effects: { textPopups: boolean, motionReduced?: boolean },
     *           random?: () => number }} deps
     */
    constructor({ state, effects, random = Math.random }) {
        this.state = state;
        this.effects = effects;
        this.random = random;
        this.bonusSlot = 0;
        this.exitDirection = 0; // 0=left, 1=right, 2=up
    }

    show(text, type = '') {
        if (!this.effects.textPopups) return;
        const el = document.createElement('div');
        el.className = `bonus-message ${type}`;
        el.textContent = text;

        // Random tilt ±10 degrees
        const tilt = (this.random() * 20 - 10).toFixed(1);
        // Stagger vertical start so simultaneous messages don't overlap
        const slot = this.bonusSlot;
        this.bonusSlot = (this.bonusSlot + 1) % BONUS_SLOTS;
        const startTop = 32 + slot * BONUS_SLOT_OFFSET;

        // Cycle exit: left → right → up
        const dir = this.exitDirection;
        this.exitDirection = (this.exitDirection + 1) % 3;

        el.style.top = startTop + 'vh';

        document.getElementById('bonus-container').appendChild(el);

        // Build exit keyframe based on direction
        const rot = `rotate(${tilt}deg)`;
        let exitTransform, exitTop;
        if (dir === 0) {
            // Stage left — pure horizontal
            const exitTilt = (parseFloat(tilt) - 20).toFixed(1);
            exitTransform = `translateX(-200%) scale(0.6) rotate(${exitTilt}deg)`;
            exitTop = startTop + 'vh';
        } else if (dir === 1) {
            // Stage right — pure horizontal
            const exitTilt = (parseFloat(tilt) + 20).toFixed(1);
            exitTransform = `translateX(100%) scale(0.6) rotate(${exitTilt}deg)`;
            exitTop = startTop + 'vh';
        } else {
            // Up — pure vertical
            exitTransform = `translateX(-50%) scale(0.5) ${rot}`;
            exitTop = (startTop - 30) + 'vh';
        }

        const frames = [
            // Pop in
            { opacity: 0, transform: `translateX(-50%) scale(0.3) ${rot}`, offset: 0 },
            { opacity: 1, transform: `translateX(-50%) scale(1.2) ${rot}`, offset: 0.08 },
            { opacity: 1, transform: `translateX(-50%) scale(1) ${rot}`, offset: 0.15 },
            // Hold — the confident pause
            { opacity: 1, transform: `translateX(-50%) scale(1) ${rot}`, top: startTop + 'vh', offset: 0.6 },
            // Hesitation
            { opacity: 0.8, transform: `translateX(-50%) scale(0.95) ${rot}`, top: startTop + 'vh', offset: 0.72 },
            // Yank off
            { opacity: 0, transform: exitTransform, top: exitTop, offset: 1 }
        ];
        el.animate(this.effects.motionReduced ? fadeInPlace(frames, 'translateX(-50%)') : frames, {
            duration: 2000 * this.state.gameSpeed,
            easing: 'ease-in',
            fill: 'forwards'
        });

        setTimeout(() => el.remove(), 2100 * this.state.gameSpeed);
    }
}

/** Show a popup for every bonus (turn event BONUS). */
export function connectBonuses(events, popups) {
    events.on(EVENTS.BONUS, (bonus) => popups.show(...BONUS_DISPLAY[bonus.type](bonus)));
}
