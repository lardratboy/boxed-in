/**
 * The shape-family Collection: every matched group, collected by its family
 * (core/families.js). Saved under localStorage 'boxedIn_families', compact like the
 * shapecollector prototype: { [signature]: { n, b, d } }
 *   n  how many times the family was found
 *   b  its bit fields (core/families.js BITS): colors, orientations and places found
 *   d  discovery order (0 for the first family ever found)
 * "This session" (since the page loaded) is kept in memory only, as { [signature]: { n, b } }.
 *
 * Saving waits up to COLLECTION.saveDelayMs after a find, so a chain saves once; the game
 * calls flush() on pagehide so nothing is lost.
 */
import { COLLECTION, COLOR_KEYS } from '../config.js';
import { SHAPES_0_9_FAMILIES, completions, familyName, findBits, groupForm } from '../core/families.js';
import { STORAGE_KEYS } from './storage.js';

/** @typedef {{ n: number, b: number, d: number }} FamilyRecord */
/** @typedef {'rainbow'|'orientations'|'walls'} Completion */
/**
 * @typedef {{ sig: string, name: string, size: number, isNew: boolean, completed: Completion[] }} Find
 *   One matched group, as recorded. `completed` lists what this find completed for the first
 *   time (always empty for a new family).
 */

const isCount = (v) => Number.isInteger(v) && v >= 0;

/**
 * Families for a 0.9 save, from its named shapes (an L and a J are one family now, and so are
 * the c-shape and u-shape). Counts add up; colors, orientations and places were not recorded
 * in 0.9, so they start empty. Discovery order follows each family's earliest firstDate.
 * @param {Record<string, { count?: number, firstDate?: string|null }>} [shapes]  boxedIn_goals.shapes
 * @returns {Record<string, FamilyRecord>}
 */
export function familiesFrom09(shapes) {
    /** @type {Map<string, { n: number, first: string|null }>} */
    const found = new Map();
    for (const [key, sig] of Object.entries(SHAPES_0_9_FAMILIES)) {
        const entry = shapes?.[key];
        if (!entry || !isCount(entry.count) || entry.count === 0) continue;
        const f = found.get(sig) ?? { n: 0, first: null };
        f.n += entry.count;
        const date = typeof entry.firstDate === 'string' ? entry.firstDate : null;
        if (date && (!f.first || date < f.first)) f.first = date;
        found.set(sig, f);
    }
    const ordered = [...found].sort(([, a], [, b]) => (a.first === b.first ? 0 : !a.first ? 1 : !b.first ? -1 : a.first < b.first ? -1 : 1));
    return Object.fromEntries(ordered.map(([sig, f], d) => [sig, { n: f.n, b: 0, d }]));
}

export class FamilyCollection {
    /**
     * @param {{ storage?: Storage, colorsInPlay?: () => string[],
     *           schedule?: (fn: () => void, ms: number) => any, cancel?: (id: any) => void,
     *           shapes09?: Record<string, { count?: number, firstDate?: string|null }> }} [deps]
     *   shapes09: boxedIn_goals.shapes, read only when nothing is saved under boxedIn_families
     */
    constructor({ storage = globalThis.localStorage, colorsInPlay = () => COLOR_KEYS,
        schedule = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id), shapes09 } = {}) {
        this.storage = storage;
        this.storageKey = STORAGE_KEYS.families;
        this.colorsInPlay = colorsInPlay;
        this.schedule = schedule;
        this.cancel = cancel;
        this.saveTimer = null;
        this.savePending = false;
        /** @type {Record<string, FamilyRecord>} all time */
        this.families = this.load(shapes09);
        /** @type {Record<string, { n: number, b: number }>} since the page loaded */
        this.session = {};
        this.nextOrder = Math.max(-1, ...Object.values(this.families).map(f => f.d)) + 1;
        this.sessionStart = this.nextOrder;
    }

    /** Called after every find. No-op here; the game overrides it to show toasts. @param {Find} find */
    onFind(find) {}

    /** @param {Record<string, any>} [shapes09] @returns {Record<string, FamilyRecord>} */
    load(shapes09) {
        let raw = null;
        try {
            raw = this.storage.getItem(this.storageKey);
            if (raw !== null) {
                const data = JSON.parse(raw);
                if (data && typeof data === 'object' && !Array.isArray(data)) return sanitize(data);
                console.warn('Ignoring saved families that are not an object');
            }
        } catch (e) { console.warn('Failed to load families:', e); }
        return raw === null ? familiesFrom09(shapes09) : {};
    }

    /** Save now (and drop a pending delayed save). */
    save() {
        if (this.savePending) { this.savePending = false; this.cancel(this.saveTimer); }
        try { this.storage.setItem(this.storageKey, JSON.stringify(this.families)); }
        catch (e) { console.warn('Failed to save families:', e); }
    }

    /** Save soon: once per COLLECTION.saveDelayMs at most. */
    scheduleSave() {
        if (this.savePending) return;
        this.savePending = true;
        this.saveTimer = this.schedule(() => { if (this.savePending) this.save(); }, COLLECTION.saveDelayMs);
    }

    /** Save now if a save is pending (on pagehide). */
    flush() { if (this.savePending) this.save(); }

    /** Forget every family, all time and this session, and save. */
    reset() {
        this.families = {};
        this.session = {};
        this.nextOrder = 0;
        this.sessionStart = 0;
        this.save();
    }

    /** Indexes in COLOR_KEYS of the colors in play now. */
    colorIndexesInPlay() { return this.colorsInPlay().map(k => COLOR_KEYS.indexOf(k)).filter(i => i >= 0); }

    /**
     * Collect one matched group.
     * @param {import('../core/cube.js').LogicalCube[]} cubes  a connected group of one color
     * @returns {Find}
     */
    record(cubes) {
        const form = groupForm(cubes);
        const bits = findBits(form, COLOR_KEYS.indexOf(cubes[0].colorKey));
        const inPlay = this.colorIndexesInPlay();

        const isNew = !Object.hasOwn(this.families, form.sig);
        if (isNew) this.families[form.sig] = { n: 0, b: 0, d: this.nextOrder++ };
        const entry = this.families[form.sig];
        const before = completions(form.sig, entry.b, inPlay);
        entry.n++;
        entry.b = (entry.b | bits) >>> 0;
        const after = completions(form.sig, entry.b, inPlay);
        const completed = isNew ? [] : /** @type {Completion[]} */ (Object.keys(after).filter(k => after[k] && !before[k]));

        const s = this.session[form.sig] ??= { n: 0, b: 0 };
        s.n++;
        s.b = (s.b | bits) >>> 0;

        this.scheduleSave();
        const find = { sig: form.sig, name: familyName(form.sig), size: form.size, isNew, completed };
        this.onFind(find);
        return find;
    }

    /**
     * The families of one scope, as records. A session record carries the family's all-time
     * discovery order, so both scopes sort by it.
     * @param {'all'|'session'} scope @returns {(FamilyRecord & { sig: string })[]}
     */
    list(scope = 'all') {
        if (scope === 'all') return Object.entries(this.families).map(([sig, f]) => ({ sig, ...f }));
        return Object.entries(this.session).map(([sig, f]) => ({ sig, ...f, d: this.families[sig]?.d ?? 0 }));
    }

    /** How many families were found for the first time this session. */
    newThisSession() { return Object.values(this.families).filter(f => f.d >= this.sessionStart).length; }
}

/**
 * Keep the well-formed entries of a saved object; a malformed one is dropped rather than
 * breaking the panel. Missing discovery orders go after the known ones.
 * @param {Record<string, any>} data @returns {Record<string, FamilyRecord>}
 */
function sanitize(data) {
    const out = {};
    let next = Math.max(-1, ...Object.values(data).map(f => (isCount(f?.d) ? f.d : -1))) + 1;
    for (const [sig, f] of Object.entries(data)) {
        if (!f || typeof f !== 'object' || !isCount(f.n) || !/^(c:)?-?\d/.test(sig)) continue;
        out[sig] = { n: f.n, b: Number.isInteger(f.b) ? f.b >>> 0 : 0, d: isCount(f.d) ? f.d : next++ };
    }
    return out;
}
