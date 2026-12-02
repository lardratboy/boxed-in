/**
 * The debug bar (D): the state of the cube under the mouse. The original debug object.
 */

export class DebugBar {
    /**
     * @param {HTMLElement} bar
     * @param {import('./input.js').Picker} picker
     */
    constructor(bar, picker) {
        this.enabled = false;
        this.bar = bar;
        this.picker = picker;
        this.hoveredCube = null;
    }

    toggle() {
        this.enabled = !this.enabled;
        this.bar.classList.toggle('active', this.enabled);
        if (!this.enabled) {
            this.bar.innerHTML = '';
            this.hoveredCube = null;
        }
    }

    updateFromMouse(clientX, clientY) {
        if (!this.enabled) return;
        const { hit, cube } = this.picker.pick(clientX, clientY);
        this.hoveredCube = hit ? (cube || null) : null;
        this.render();
    }

    render() {
        if (!this.enabled) return;
        const c = this.hoveredCube;
        if (!c) {
            this.bar.innerHTML = '<span class="debug-label">No cube under cursor</span>';
            return;
        }
        const s = (label, val) => `<span class="debug-label">${label}:</span><span class="debug-value">${val}</span>`;
        const sep = '<span class="debug-sep">|</span>';
        this.bar.innerHTML = [
            s('plane', c.plane),
            s('grid', `${c.gridX},${c.gridY},${c.gridZ}`),
            s('color', c.colorKey),
            s('pos', `${c.position.x.toFixed(2)},${c.position.y.toFixed(2)},${c.position.z.toFixed(2)}`),
            s('scale', c.scale.toFixed(2)),
            s('sel', c.isSelected),
            s('dying', c.isDying),
            s('mPhase', c.matchPhase)
        ].join(sep);
    }

    /** Follow the mouse while the bar is on. */
    connect() {
        window.addEventListener('mousemove', e => {
            if (this.enabled) this.updateFromMouse(e.clientX, e.clientY);
        });
    }
}
