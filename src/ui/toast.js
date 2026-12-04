/**
 * The Collection toast: "New! <name> discovered" and completions. Toasts queue and show one at
 * a time, each with the Goal Discovered jingle. Its timings are real time (not scaled by
 * gameSpeed), as in the original.
 *
 * Which finds get a toast (2.4): each award the first time; each new family up to
 * COLLECTION.toastMaxCells cells, or named, or at the corner; and each completion. Other new
 * families share one "+N new shapes" toast (while it waits in the queue, more add to it), and so
 * does every new family while COLLECTION.toastMaxWaiting toasts already wait, so a burst of
 * discoveries early on does not keep toasting long after the moves that made them.
 */
import { COLLECTION } from '../config.js';
import { FAMILY_NAMES, isCornerFamily } from '../core/families.js';
import { el } from './dom.js';
import { drawFamily } from './shape-drawing.js';

const TOAST_SHOW_MS = 2500;
const TOAST_GAP_MS = 300;

/** What each completion says. */
export const COMPLETION_TOASTS = {
    rainbow: { icon: '🌈', title: 'Rainbow!', text: (name) => ` ${name} in every color` },
    orientations: { icon: '🔄', title: 'Every Way!', text: (name) => ` ${name} in all its orientations` },
    walls: { icon: '🧱', title: 'Every Wall!', text: (name) => ` ${name} on all three walls` },
};

/**
 * @typedef {{ icon: string | (() => Element), title: string, text: string, more?: number }} Toast
 *   more: set on the shared toast for big new families (how many it counts)
 */

/** The notice of a stuck board's reshuffle (2.15). @type {Toast} */
export const SHUFFLE_TOAST = { icon: '🔀', title: 'No moves left!', text: ' Shuffling the cubes' };

/** Whether a new family gets a toast of its own. @param {import('../persistence/families.js').Find} find */
export const announcesFamily = (find) => find.size <= COLLECTION.toastMaxCells || isCornerFamily(find.sig) || FAMILY_NAMES.has(find.sig);

export class ShapeToast {
    /**
     * @param {{ awards: Record<string, { name: string, icon: string }>,
     *           sound: { goalDiscovered(): void } }} deps
     */
    constructor({ awards, sound }) {
        this.awards = awards;
        this.sound = sound;
        /** @type {Toast[]} */
        this.toastQueue = [];
        this.isShowingToast = false;
        /** @type {Toast|null} the toast on screen */
        this.current = null;
        /** The pending timer: the one that hides the toast on screen, or the gap before the next. */
        this.timer = null;
    }

    /** @param {string} key  an award key (core/awards.js) */
    queueAward(key) {
        const award = this.awards[key];
        this.queue({ icon: award.icon, title: 'New!', text: ` ${award.name} discovered` });
    }

    /** @param {import('../persistence/families.js').Find} find */
    queueFind(find) {
        if (find.isNew && announcesFamily(find) && this.toastQueue.length < COLLECTION.toastMaxWaiting) {
            this.queue({ icon: () => drawFamily(find.sig, { size: 30 }), title: 'New!', text: ` ${find.name} discovered` });
        } else if (find.isNew) {
            const last = this.toastQueue[this.toastQueue.length - 1];
            if (last?.more) last.more++;
            else this.queue({ icon: '✨', title: '', text: '', more: 1 });
        }
        for (const c of find.completed) {
            const t = COMPLETION_TOASTS[c];
            this.queue({ icon: t.icon, title: t.title, text: t.text(find.name) });
        }
    }

    /**
     * @param {Toast} toast
     * @param {{ next?: boolean, now?: boolean }} [opts]  next: show it before the toasts already waiting
     *   (a level-up, 2.8); now: show it at once, cutting short the toast on screen, which then shows
     *   again after it (a stuck board's notice, 2.15, which must come before the cubes move)
     */
    queue(toast, { next = false, now = false } = {}) {
        if (now && this.isShowingToast) {
            clearTimeout(this.timer);
            if (this.current) this.toastQueue.unshift(this.current);
            this.toastQueue.unshift(toast);
            this.showNextToast();
            return;
        }
        if (next) this.toastQueue.unshift(toast);
        else this.toastQueue.push(toast);
        if (!this.isShowingToast) this.showNextToast();
    }

    showNextToast() {
        if (!this.toastQueue.length) { this.isShowingToast = false; return; }
        this.isShowingToast = true;
        const t = this.toastQueue.shift();
        this.current = t;
        const title = t.more ? `+${t.more}` : t.title;
        const text = t.more ? ` new ${t.more > 1 ? 'shapes' : 'shape'} in the Collection` : t.text;

        const toast = document.getElementById('goal-toast');
        const icon = toast.querySelector('.toast-icon');
        if (typeof t.icon === 'function') icon.replaceChildren(t.icon());
        else icon.textContent = t.icon;
        toast.querySelector('.toast-text').replaceChildren(el('strong', { text: title }), text);
        this.sound.goalDiscovered();
        toast.classList.add('visible');

        this.timer = setTimeout(() => {
            toast.classList.remove('visible');
            this.current = null;
            this.timer = setTimeout(() => this.showNextToast(), TOAST_GAP_MS);
        }, TOAST_SHOW_MS);
    }
}
