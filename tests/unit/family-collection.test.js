import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { COLLECTION, COLOR_KEYS } from '../../src/config.js';
import { FAMILY_NAMES, SHAPES_0_9_FAMILIES, findBits, groupForm } from '../../src/core/families.js';
import { FamilyCollection, familiesFrom09 } from '../../src/persistence/families.js';
import { STORAGE_KEYS } from '../../src/persistence/storage.js';
import { manualClock } from './manual-clock.js';
import { memoryStorage } from './original-source.js';

const KEY = STORAGE_KEYS.families;
const named = (name) => [...FAMILY_NAMES].find(([, n]) => n === name)[0];
const left = (y, z, colorKey = 'red') => ({ plane: 'left', gridX: -1, gridY: y, gridZ: z, colorKey });
const right = (x, y, colorKey = 'red') => ({ plane: 'right', gridX: x, gridY: y, gridZ: -1, colorKey });
const floor = (x, z, colorKey = 'red') => ({ plane: 'floor', gridX: x, gridY: -1, gridZ: z, colorKey });
/** A horizontal line of 3 on a wall, in a color. */
const line3 = (plane, colorKey = 'red') => ({
  left: [left(0, 0, colorKey), left(0, 1, colorKey), left(0, 2, colorKey)],
  right: [right(0, 0, colorKey), right(1, 0, colorKey), right(2, 0, colorKey)],
  floor: [floor(0, 0, colorKey), floor(1, 0, colorKey), floor(2, 0, colorKey)],
}[plane]);
const vertical3 = (colorKey = 'red') => [floor(0, 0, colorKey), floor(0, 1, colorKey), floor(0, 2, colorKey)];

function make({ storage = memoryStorage(), colors = COLOR_KEYS.slice(0, 5), shapes09 } = {}) {
  const clock = manualClock();
  const finds = [];
  const fc = new FamilyCollection({ storage, colorsInPlay: () => colors, schedule: clock.schedule, cancel: () => {}, shapes09 });
  fc.onFind = (f) => finds.push(f);
  return { fc, clock, storage, finds };
}

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe('recording finds', () => {
  it('a new family gets the next discovery order; finding it again counts it', () => {
    const { fc, finds } = make();
    expect(fc.record(line3('floor'))).toEqual({ sig: named('Line (3)'), name: 'Line (3)', size: 3, isNew: true, completed: [] });
    fc.record([floor(0, 0), floor(1, 0), floor(1, 1)]);
    fc.record(line3('left'));
    expect(fc.families).toEqual({
      [named('Line (3)')]: { n: 2, b: (findBits(groupForm(line3('floor')), 0) | findBits(groupForm(line3('left')), 0)) >>> 0, d: 0 },
      [named('Elbow')]: { n: 1, b: findBits(groupForm([floor(0, 0), floor(1, 0), floor(1, 1)]), 0), d: 1 },
    });
    expect(finds.map((f) => [f.name, f.isNew])).toEqual([['Line (3)', true], ['Elbow', true], ['Line (3)', false]]);
  });

  it('records the color of the group', () => {
    const { fc } = make();
    fc.record(line3('floor', 'blue'));
    expect(fc.families[named('Line (3)')].b & 0xFF).toBe(1 << COLOR_KEYS.indexOf('blue'));
  });

  it('reports each completion once, the first time it is complete', () => {
    const { fc } = make();
    for (const [i, c] of COLOR_KEYS.slice(0, 4).entries()) expect(fc.record(line3('floor', c)).completed, `color ${i}`).toEqual([]);
    expect(fc.record(line3('floor', 'magenta')).completed).toEqual(['rainbow']);
    expect(fc.record(line3('floor', 'magenta')).completed).toEqual([]);
    expect(fc.record(vertical3()).completed).toEqual(['orientations']); // horizontal + vertical: all 8
    expect(fc.record(line3('left')).completed).toEqual([]);
    expect(fc.record(line3('right')).completed).toEqual(['walls']);
  });

  it('does not report a completion with the discovery (a square is every orientation at once)', () => {
    const { fc } = make();
    const square = [floor(0, 0), floor(1, 0), floor(0, 1), floor(1, 1)];
    expect(fc.record(square).completed).toEqual([]);
    expect(fc.record(square).completed).toEqual([]);
  });

  it('rainbow means every color in play now: more colors in play make it incomplete again', () => {
    const colors = COLOR_KEYS.slice(0, 5);
    const { fc } = make({ colors });
    for (const c of COLOR_KEYS.slice(0, 5)) fc.record(line3('floor', c));
    colors.push('orange');
    expect(fc.record(line3('floor', 'red')).completed).toEqual([]);
    expect(fc.record(line3('floor', 'orange')).completed).toEqual(['rainbow']);
  });

  it('keeps this session apart from all time', () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify({ [named('Line (3)')]: { n: 5, b: 1, d: 0 } }) });
    const { fc } = make({ storage });
    fc.record(line3('floor', 'green'));
    fc.record([floor(0, 0), floor(1, 0), floor(1, 1)]);
    expect(fc.session).toEqual({
      [named('Line (3)')]: { n: 1, b: findBits(groupForm(line3('floor')), 1) },
      [named('Elbow')]: { n: 1, b: findBits(groupForm([floor(0, 0), floor(1, 0), floor(1, 1)]), 0) },
    });
    expect(fc.families[named('Line (3)')].n).toBe(6);
    expect(fc.newThisSession()).toBe(1);
    expect(fc.list('session').map((f) => [f.sig, f.n, f.d])).toEqual([[named('Line (3)'), 1, 0], [named('Elbow'), 1, 1]]);
    expect(fc.list('all').map((f) => [f.sig, f.n, f.d])).toEqual([[named('Line (3)'), 6, 0], [named('Elbow'), 1, 1]]);
  });
});

describe('saving', () => {
  it('waits saveDelayMs after a find, then saves once for everything found meanwhile', () => {
    const { fc, clock, storage } = make();
    fc.record(line3('floor'));
    fc.record(line3('left'));
    expect(storage.getItem(KEY)).toBe(null);
    expect(clock.pending).toBe(1);
    clock.runAll();
    expect(clock.now).toBe(COLLECTION.saveDelayMs);
    expect(JSON.parse(storage.getItem(KEY))).toEqual(fc.families);
    fc.record(line3('right'));
    expect(JSON.parse(storage.getItem(KEY))[named('Line (3)')].n).toBe(2);
    clock.runAll();
    expect(JSON.parse(storage.getItem(KEY))[named('Line (3)')].n).toBe(3);
  });

  it('flush saves a pending find at once, and does nothing when none is pending', () => {
    const { fc, clock, storage } = make();
    const set = vi.spyOn(storage, 'setItem');
    fc.flush();
    expect(set).not.toHaveBeenCalled();
    fc.record(line3('floor'));
    fc.flush();
    expect(JSON.parse(storage.getItem(KEY))).toEqual(fc.families);
    clock.runAll(); // the delayed save no longer runs
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('reset forgets all time and this session, and saves at once', () => {
    const { fc, storage } = make();
    fc.record(line3('floor'));
    fc.reset();
    expect(fc.families).toEqual({});
    expect(fc.session).toEqual({});
    expect(storage.getItem(KEY)).toBe('{}');
    expect(fc.record(line3('floor')).isNew).toBe(true);
    expect(fc.families[named('Line (3)')].d).toBe(0);
  });

  it('a failing storage only warns', () => {
    const storage = memoryStorage();
    storage.setItem = () => { throw new Error('quota'); };
    const { fc } = make({ storage });
    fc.record(line3('floor'));
    expect(() => fc.flush()).not.toThrow();
    expect(console.warn).toHaveBeenCalled();
  });

  it('what it saves loads back the same', () => {
    const { fc, storage } = make();
    fc.record(line3('floor')); fc.record(vertical3('blue')); fc.record([left(0, 0), right(0, 0), floor(0, 0)]);
    fc.flush();
    const again = make({ storage }).fc;
    expect(again.families).toEqual(fc.families);
    expect(again.record([floor(0, 0), floor(1, 0), floor(1, 1)])).toMatchObject({ isNew: true });
    expect(again.families[named('Elbow')].d).toBe(2);
  });
});

describe('loading', () => {
  it('drops malformed entries and fills in a missing discovery order', () => {
    const saved = {
      [named('Line (3)')]: { n: 2, b: 5, d: 3 },
      [named('Elbow')]: { n: 1 },
      [named('Square')]: { n: 'x', b: 1, d: 1 },
      '<img src=x>': { n: 1, b: 1, d: 2 },
      [named('T-Shape')]: null,
    };
    const { fc } = make({ storage: memoryStorage({ [KEY]: JSON.stringify(saved) }) });
    expect(fc.families).toEqual({ [named('Line (3)')]: { n: 2, b: 5, d: 3 }, [named('Elbow')]: { n: 1, b: 0, d: 4 } });
    expect(fc.nextOrder).toBe(5);
  });

  it('starts empty on corrupt data or a saved non-object, and never reads the 0.9 shapes then', () => {
    const shapes09 = { 'line-3': { count: 3, firstDate: '2025-01-01T00:00:00.000Z' } };
    for (const raw of ['{"x', '[]', 'null', '7']) {
      expect(make({ storage: memoryStorage({ [KEY]: raw }), shapes09 }).fc.families, raw).toEqual({});
    }
  });

  it('with nothing saved, starts from the 0.9 named shapes', () => {
    const shapes09 = { 'line-3': { count: 3, firstDate: '2025-01-01T00:00:00.000Z' } };
    expect(make({ shapes09 }).fc.families).toEqual({ [named('Line (3)')]: { n: 3, b: 0, d: 0 } });
  });
});

describe('families from a 0.9 save', () => {
  const date = (d) => `2025-01-0${d}T00:00:00.000Z`;
  it('merge the L and J, and the c and u, add up counts, and order discovery by first date', () => {
    const shapes = {
      'line-3': { count: 10, firstDate: date(3) }, 'l-shape': { count: 2, firstDate: date(5) },
      'j-shape': { count: 3, firstDate: date(2) }, 'c-shape': { count: 1, firstDate: date(4) },
      'u-shape': { count: 0, firstDate: null }, 'square': { count: 0, firstDate: null },
      'blob': { count: 7, firstDate: date(1) }, 'bridge': { count: 4, firstDate: date(1) },
      'panel-clear': { count: 1, firstDate: date(1) }, 'plus': { count: 1, firstDate: null },
    };
    expect(familiesFrom09(shapes)).toEqual({
      [SHAPES_0_9_FAMILIES['j-shape']]: { n: 5, b: 0, d: 0 },
      [named('Line (3)')]: { n: 10, b: 0, d: 1 },
      [named('U-Shape')]: { n: 1, b: 0, d: 2 },
      [named('Plus')]: { n: 1, b: 0, d: 3 },
    });
  });

  it('tolerate missing or odd entries', () => {
    expect(familiesFrom09(undefined)).toEqual({});
    expect(familiesFrom09({ 'line-3': null, 'line-4': { count: -1 }, 'line-5': { count: 2.5 }, 'plus': { count: 1, firstDate: 5 } }))
      .toEqual({ [named('Plus')]: { n: 1, b: 0, d: 0 } });
  });
});
