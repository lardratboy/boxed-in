/**
 * The "New! <shape> discovered" toast. Discoveries queue and show one at a time, each
 * with the Goal Discovered jingle. The toast half of the original GoalsManager, moved
 * (its text is built with createElement since 2.3). Its timings are real time (not scaled
 * by gameSpeed), as in the original.
 */
import { el } from './dom.js';

const TOAST_SHOW_MS = 2500;
const TOAST_GAP_MS = 300;

export class ShapeToast {
    /**
     * @param {{ shapes: Record<string, { name: string, icon: string }>,
     *           sound: { goalDiscovered(): void } }} deps
     */
    constructor({ shapes, sound }) {
        this.shapes = shapes;
        this.sound = sound;
        this.toastQueue = [];
        this.isShowingToast = false;
    }

    /** @param {string} key  a shape key (core/shapes.js) */
    queueToast(key) {
        this.toastQueue.push(key);
        if (!this.isShowingToast) this.showNextToast();
    }

    showNextToast() {
        if (!this.toastQueue.length) { this.isShowingToast = false; return; }
        this.isShowingToast = true;
        const key = this.toastQueue.shift();
        const shape = this.shapes[key];

        const toast = document.getElementById('goal-toast');
        toast.querySelector('.toast-icon').textContent = shape.icon;
        toast.querySelector('.toast-text').replaceChildren(el('strong', { text: 'New!' }), ` ${shape.name} discovered`);
        this.sound.goalDiscovered();
        toast.classList.add('visible');

        setTimeout(() => {
            toast.classList.remove('visible');
            setTimeout(() => this.showNextToast(), TOAST_GAP_MS);
        }, TOAST_SHOW_MS);
    }
}
