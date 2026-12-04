/**
 * The heads-up display: the (lifetime) score with its count-up animation, the blocks
 * counter with +N popups, the chain score flash, and the combo multiplier with its
 * record teaser. Driven by turn events. The original HUD functions, moved verbatim.
 * While motion is reduced (2.11) the popups fade in place and the multiplier does not throb.
 */
import { EVENTS } from '../game/events.js';
import { fadeInPlace } from './motion.js';

/** ms for the score to count up to a new value. */
const SCORE_ANIMATION_MS = 1500;

export class Hud {
    /**
     * @param {{ state: import('../game/game-state.js').GameState,
     *           effects: { textPopups: boolean, motionReduced?: boolean },
     *           progress: import('../persistence/progress.js').Progress }} deps
     *   progress is read for the best combo (the teaser compares the combo with it)
     */
    constructor({ state, effects, progress }) {
        this.state = state;
        this.effects = effects;
        this.progress = progress;
        this.displayedScore = state.score;
        this.scoreAnimationId = null;
        this.comboThrob = null;
        this.comboBaseScale = 1;
    }

    /**
     * Keyframes as given, or as a fade holding `rest` while motion is reduced (2.11).
     * @param {Keyframe[]} frames @param {string} rest
     */
    still(frames, rest) { return this.effects.motionReduced ? fadeInPlace(frames, rest) : frames; }

    /** Write a score without animating or changing the displayed value (replay scrubbing). */
    renderScore(score) {
        document.getElementById('score').textContent = `Score: ${score.toLocaleString()}`;
    }

    /** Jump to a score with no animation. */
    setScore(score) {
        this.displayedScore = score;
        this.renderScore(score);
    }

    animateScore(targetScore) {
        if (this.scoreAnimationId) cancelAnimationFrame(this.scoreAnimationId);
        const startScore = this.displayedScore;
        const startTime = performance.now();
        const duration = SCORE_ANIMATION_MS;
        const scoreEl = document.getElementById('score');

        const update = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            this.displayedScore = Math.round(startScore + (targetScore - startScore) * eased);
            scoreEl.textContent = `Score: ${this.displayedScore.toLocaleString()}`;
            if (progress < 1) this.scoreAnimationId = requestAnimationFrame(update);
            else { this.displayedScore = targetScore; scoreEl.textContent = `Score: ${targetScore.toLocaleString()}`; this.scoreAnimationId = null; }
        };
        this.scoreAnimationId = requestAnimationFrame(update);
    }

    /** A new swap: clear the combo display, teaser and blocks counter. */
    clearForSwap() {
        // Clean up combo display
        if (this.comboThrob) { this.comboThrob.cancel(); this.comboThrob = null; }
        this.comboBaseScale = 1;
        const comboEl = document.getElementById('combo-display');
        const multiplierSpan = comboEl.querySelector('.combo-multiplier');
        multiplierSpan.textContent = '';
        multiplierSpan.style.color = '';
        multiplierSpan.style.textShadow = '';
        multiplierSpan.getAnimations().forEach(a => a.cancel());
        comboEl.classList.remove('active');
        // Clean up teaser
        const teaserEl = document.getElementById('combo-teaser');
        teaserEl.textContent = '';
        teaserEl.classList.remove('active');
        // Reset blocks counter
        const blocksEl = document.getElementById('blocks-counter');
        blocksEl.textContent = '🟦 0';
        blocksEl.classList.remove('active');
    }

    // Blocks counter update and +N popup
    updateBlocksCounter(cubesCleared, total) {
        const blocksEl = document.getElementById('blocks-counter');
        blocksEl.textContent = `🟦 ${total}`;
        blocksEl.classList.add('active');

        // +N popup floats up from blocks counter
        if (!this.effects.textPopups) return;
        const popup = document.createElement('div');
        popup.className = 'blocks-popup';
        popup.textContent = `+${cubesCleared}`;

        // Position near the blocks counter
        const rect = blocksEl.getBoundingClientRect();
        popup.style.left = (rect.left + rect.width / 2) + 'px';
        popup.style.top = rect.top + 'px';
        document.body.appendChild(popup);

        popup.animate(this.still([
            { transform: 'translate(-50%, 0)', opacity: 1, offset: 0 },
            { transform: 'translate(-50%, -30px)', opacity: 1, offset: 0.5 },
            { transform: 'translate(-50%, -50px)', opacity: 0, offset: 1 }
        ], 'translate(-50%, 0)'), { duration: 600 * this.state.gameSpeed, easing: 'ease-out', fill: 'forwards' }).onfinish = () => popup.remove();
    }

    fadeOutBlocksCounter() {
        const blocksEl = document.getElementById('blocks-counter');
        setTimeout(() => { blocksEl.classList.remove('active'); }, 800 * this.state.gameSpeed);
    }

    // Chain-end score flash: "15 × 3 = 45"
    showChainScoreFlash(cubes, combo, total) {
        if (!this.effects.textPopups) return;
        if (combo <= 1 && cubes < 5) return; // Skip trivial single matches
        const flash = document.createElement('div');
        flash.className = 'chain-score-flash';
        if (combo > 1) {
            flash.textContent = `${cubes} × ${combo} = ${total}`;
        } else {
            flash.textContent = `+${total}`;
        }
        const uiLayer = document.getElementById('ui-layer');
        uiLayer.appendChild(flash);

        flash.animate(this.still([
            { opacity: 0, transform: 'translateY(0)', offset: 0 },
            { opacity: 1, transform: 'translateY(0)', offset: 0.15 },
            { opacity: 1, transform: 'translateY(0)', offset: 0.6 },
            { opacity: 0, transform: 'translateY(-10px)', offset: 1 }
        ], 'translateY(0)'), { duration: 1200 * this.state.gameSpeed, easing: 'ease-out', fill: 'forwards' }).onfinish = () => flash.remove();
    }

    // Combo HUD throb
    throbComboDisplay(level) {
        const el = document.getElementById('combo-display');
        const multiplierSpan = el.querySelector('.combo-multiplier');
        const teaserEl = document.getElementById('combo-teaser');

        // Update multiplier text
        multiplierSpan.textContent = `×${level}`;
        el.classList.add('active');

        // Combo teaser: show proximity to best combo in subscript
        const bestCombo = this.progress.data.stats.maxCombo;
        const teaserThreshold = Math.ceil(bestCombo * 0.35);
        if (bestCombo >= 3 && level > bestCombo) {
            teaserEl.textContent = `new record +${level - bestCombo}`;
            teaserEl.classList.add('active');
        } else if (bestCombo >= 3 && level === bestCombo) {
            teaserEl.textContent = 'nice';
            teaserEl.classList.add('active');
        } else if (bestCombo >= 3 && level >= teaserThreshold) {
            teaserEl.textContent = `current highest ×${bestCombo}`;
            teaserEl.classList.add('active');
        } else {
            teaserEl.textContent = '';
            teaserEl.classList.remove('active');
        }

        // Throb only the multiplier span
        this.comboBaseScale = 1 + (level - 2) * 0.08;
        const rest = Math.min(this.comboBaseScale, 1.6);
        const peak = rest + 0.25 + level * 0.05;

        // Color intensifies on multiplier
        const r = Math.min(255, 200 + level * 20);
        const g = Math.max(0, 60 - level * 12);
        multiplierSpan.style.color = `rgb(${r}, ${g}, ${Math.round(g * 1.5)})`;
        multiplierSpan.style.textShadow = `0 0 15px rgb(${r}, 0, ${g}), 0 0 ${15 + level * 5}px rgb(${r}, 0, 0)`;

        if (this.comboThrob) this.comboThrob.cancel();
        const throbOpts = { duration: 350 * this.state.gameSpeed, easing: 'cubic-bezier(0.175, 0.885, 0.32, 1.275)', fill: 'forwards' };
        this.comboThrob = multiplierSpan.animate(this.still([
            { transform: `scale(${rest})`, offset: 0 },
            { transform: `scale(${peak})`, offset: 0.3 },
            { transform: `scale(${rest * 0.9})`, offset: 0.6 },
            { transform: `scale(${rest})`, offset: 1 }
        ], 'scale(1)'), throbOpts);
    }

    resetComboDisplay(holdDelay = 0, scaleUp = false) {
        const el = document.getElementById('combo-display');
        const multiplierSpan = el.querySelector('.combo-multiplier');
        const teaserEl = document.getElementById('combo-teaser');
        if (this.comboThrob) { this.comboThrob.cancel(); this.comboThrob = null; }
        this.comboBaseScale = 1;

        const doExit = () => {
            const exitScale = scaleUp ? 'scale(2.5)' : 'scale(0.5)';
            multiplierSpan.animate(this.still([
                { transform: 'scale(1)', opacity: 1, offset: 0 },
                { transform: exitScale, opacity: 0, offset: 1 }
            ], 'scale(1)'), { duration: scaleUp ? 500 * this.state.gameSpeed : 300 * this.state.gameSpeed, easing: 'ease-out', fill: 'forwards' }).onfinish = () => {
                multiplierSpan.textContent = '';
                multiplierSpan.style.color = '';
                multiplierSpan.style.textShadow = '';
                multiplierSpan.getAnimations().forEach(a => a.cancel());
                el.classList.remove('active');
            };
            // Fade out teaser
            teaserEl.classList.remove('active');
            setTimeout(() => { teaserEl.textContent = ''; }, 300);
        };

        if (holdDelay > 0) {
            setTimeout(doExit, holdDelay * this.state.gameSpeed);
        } else {
            doExit();
        }
    }

    /** The turn is over: flash the chain score, then retire the counter and combo display. */
    endChain({ comboLevel, cubesCleared, points, interacted, replaying }) {
        // Capture teaser state BEFORE updating the record
        const bestCombo = this.progress.data.stats.maxCombo;
        const teaserThreshold = Math.ceil(bestCombo * 0.35);
        const hitRecord = bestCombo >= 3 && comboLevel >= bestCombo;
        const newRecord = bestCombo >= 3 && comboLevel > bestCombo;
        const nearRecord = bestCombo >= 3 && comboLevel >= teaserThreshold && !hitRecord;
        if (cubesCleared > 0 && interacted && !replaying) this.showChainScoreFlash(cubesCleared, comboLevel, points);
        this.fadeOutBlocksCounter();
        if (comboLevel > 1) {
            const holdDelay = hitRecord ? 2500 : nearRecord ? 1500 : 750;
            this.resetComboDisplay(holdDelay, newRecord);
        }
        else {
            // Non-combo: clear multiplier after brief pause
            setTimeout(() => {
                const el = document.getElementById('combo-display');
                el.querySelector('.combo-multiplier').textContent = '';
                el.classList.remove('active');
            }, 750 * this.state.gameSpeed);
        }
    }
}

/**
 * Drive the HUD from turn events. Subscribe before progress tracking: on CHAIN_END the
 * HUD reads the previous best combo, which progress tracking then raises.
 * @param {import('../game/events.js').Emitter} events @param {Hud} hud
 */
export function connectHud(events, hud) {
    events.on(EVENTS.SWAP, () => hud.clearForSwap());
    events.on(EVENTS.ROUND, ({ comboLevel, cubesCleared, comboCubesTotal, interacted }) => {
        // Update blocks counter with +N popup
        if (interacted) hud.updateBlocksCounter(cubesCleared, comboCubesTotal);
        if (comboLevel > 1) hud.throbComboDisplay(comboLevel);
    });
    events.on(EVENTS.SCORE, ({ score }) => hud.animateScore(score));
    events.on(EVENTS.CHAIN_END, (e) => hud.endChain(e));
    // An abandoned chain leaves no combo, teaser or counter behind (clearForSwap resets all three).
    events.on(EVENTS.CHAIN_CANCEL, () => hud.clearForSwap());
    connectReplayScore(events, hud);
}

/**
 * Replay jumps the score (no count-up); a historical score is only written, not adopted.
 * @param {import('../game/events.js').Emitter} events @param {Hud} hud
 */
export function connectReplayScore(events, hud) {
    events.on(EVENTS.REPLAY_SCORE, ({ score, live }) => (live ? hud.setScore(score) : hud.renderScore(score)));
}
