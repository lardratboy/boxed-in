import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ColorManager, DEFAULT_COLOR_MAP } from '../../src/persistence/colors.js';
import { Progress } from '../../src/persistence/progress.js';
import { SettingsManager } from '../../src/persistence/settings.js';
import { STORAGE_KEYS } from '../../src/persistence/storage.js';
import { mulberry32 } from '../../src/core/rng.js';
import { loadOriginalClass, loadOriginalConst, memoryStorage } from './original-source.js';

/**
 * The persistence classes must read and write exactly what the prototype did, so that
 * every player's saved settings, colors and progress keep working. Each test runs the
 * original class (loaded from original/boxed-in.html) and ours on the same storage.
 */
const Original = {
  Settings: (storage) => new (loadOriginalClass('SettingsManager', { localStorage: storage }))(),
  Colors: (storage) => new (loadOriginalClass('ColorManager', { localStorage: storage, defaultColorMap: loadOriginalConst('defaultColorMap') }))(),
  Progress(storage, discovered = []) {
    const GoalsManager = loadOriginalClass('GoalsManager', { localStorage: storage, soundManager: {}, document: undefined });
    const g = new GoalsManager();
    g.queueToast = (key) => discovered.push(key); // the original's toast is DOM; record instead
    return g;
  },
};
const Ours = {
  Settings: (storage) => new SettingsManager(storage),
  Colors: (storage) => new ColorManager(storage),
  Progress(storage, discovered = []) {
    const p = new Progress(storage);
    p.onDiscover = (key) => discovered.push(key);
    return p;
  },
};
const store = (key, value) => memoryStorage(value === undefined ? {} : { [key]: value });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-04T05:06:07.000Z'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('storage keys', () => {
  it('are the ones the prototype used', () => {
    expect(STORAGE_KEYS).toEqual({
      settings: 'boxedIn_settings', colors: 'boxedIn_colors', progress: 'boxedIn_goals', replay: 'boxedin-replay',
    });
  });
});

describe('SettingsManager loads what the original loads', () => {
  const cases = {
    'nothing saved': undefined,
    'a full save': JSON.stringify({ ...Ours.Settings(memoryStorage()).data, swapMode: 'free', minMatchSize: 3, sndSwap: false }),
    'an older save missing newer keys': JSON.stringify({ soundEnabled: false, usingNumbers: true, swapMode: 'neumann', minMatchSize: 5, colorCount: 8 }),
    'unknown extra keys': JSON.stringify({ futureThing: 1, colorCount: 7 }),
    'corrupt JSON': '{"soundEnabled": tru',
    'JSON null': 'null',
  };
  it.each(Object.entries(cases))('%s', (_, saved) => {
    const k = STORAGE_KEYS.settings;
    expect(Ours.Settings(store(k, saved)).data).toEqual(Original.Settings(store(k, saved)).data);
  });

  it('writes what the original reads, and the other way round', () => {
    const a = memoryStorage();
    const ours = Ours.Settings(a);
    ours.set('colorCount', 8); ours.set('flairStarfield', false);
    expect(Original.Settings(a).data).toEqual(ours.data);
    const b = memoryStorage();
    const theirs = Original.Settings(b);
    theirs.set('swapMode', 'free'); theirs.set('sndCombo', false);
    expect(Ours.Settings(b).data).toEqual(theirs.data);
    expect(b.getItem(STORAGE_KEYS.settings)).toBe(JSON.stringify(theirs.data));
  });
});

describe('ColorManager loads what the original loads', () => {
  const cases = {
    'nothing saved': undefined,
    'customized colors': JSON.stringify({ colors: { ...DEFAULT_COLOR_MAP, red: 0x123456, cyan: 0xabcdef } }),
    // Saved colors replace the whole map, so missing keys load as undefined (as in the original).
    'a partial color map': JSON.stringify({ colors: { red: 0x111111 } }),
    'corrupt JSON': '{"colors":',
  };
  it.each(Object.entries(cases))('%s', (_, saved) => {
    const k = STORAGE_KEYS.colors;
    const ours = Ours.Colors(store(k, saved)), theirs = Original.Colors(store(k, saved));
    expect(ours.data).toEqual(theirs.data);
    expect(Object.keys(ours.getColorMap())).toEqual(Object.keys(theirs.getColorMap())); // key order = play order
  });

  it('has the original default colors, and converts hex the same way', () => {
    expect(DEFAULT_COLOR_MAP).toEqual(loadOriginalConst('defaultColorMap'));
    const ours = Ours.Colors(memoryStorage()), theirs = Original.Colors(memoryStorage());
    for (const hex of ['#000000', '#ff00de', '#0A0B0C', 'abcdef']) expect(ours.hexToInt(hex)).toBe(theirs.hexToInt(hex));
    for (const n of [0, 255, 0x33cc00, 0xffffff]) expect(ours.intToHex(n)).toBe(theirs.intToHex(n));
  });

  it('writes the same JSON as the original', () => {
    const a = memoryStorage(), b = memoryStorage();
    for (const m of [Ours.Colors(a), Original.Colors(b)]) { m.setColor('blue', 0x010203); m.save(); }
    expect(a.getItem(STORAGE_KEYS.colors)).toBe(b.getItem(STORAGE_KEYS.colors));
  });
});

// Cubes for recordMatch: a few known shapes on one face, plus groups spanning faces.
const floor = (x, z) => ({ plane: 'floor', gridX: x, gridY: -1, gridZ: z });
const left = (y, z) => ({ plane: 'left', gridX: -1, gridY: y, gridZ: z });
const GROUPS = [
  [floor(0, 0), floor(1, 0), floor(2, 0)],                          // line-3
  [floor(0, 0), floor(1, 0), floor(2, 0), floor(1, 1)],             // t-shape
  [floor(0, 0), floor(1, 0), floor(1, 1), floor(2, 1)],             // Z: not recognized, not counted
  [floor(0, 0), floor(1, 0), floor(0, 1), floor(1, 1)],             // square
  [left(0, 0), floor(0, 0), floor(0, 1)],                            // bridge
  [floor(0, 0), floor(0, 1), floor(0, 2), floor(0, 3), floor(0, 4), floor(1, 4)], // 6 cells: blob
];

describe('Progress loads what the original loads', () => {
  const full = (() => {
    const p = Ours.Progress(memoryStorage());
    p.recordMatch(GROUPS[0]); p.recordBoxedIn(); p.updateMaxCombo(7); p.data.stats.lifetimeScore = 12345;
    return JSON.stringify(p.data);
  })();
  const old = JSON.parse(full);
  delete old.stats.tripleThreats; delete old.stats.panelClears; delete old.stats.lifetimeScore;
  delete old.shapes.bridge; delete old.shapes['panel-clear']; delete old.shapes.blob;
  const cases = {
    'nothing saved': undefined,
    'a full save': full,
    'an older save missing newer stats and shapes': JSON.stringify(old),
    'a save with no shapes object (the original falls back to defaults)': JSON.stringify({ stats: {} }),
    'corrupt JSON': '{"shapes"',
  };
  it.each(Object.entries(cases))('%s', (_, saved) => {
    const k = STORAGE_KEYS.progress;
    expect(Ours.Progress(store(k, saved)).data).toEqual(Original.Progress(store(k, saved)).data);
  });
});

describe('Progress records what the original records', () => {
  it('for a random sequence of 400 events, with identical saved JSON after each', () => {
    const a = memoryStorage(), b = memoryStorage();
    const foundOurs = [], foundTheirs = [];
    const ours = Ours.Progress(a, foundOurs), theirs = Original.Progress(b, foundTheirs);
    const rng = mulberry32(5);
    const events = [
      (m) => m.recordMatch(GROUPS[Math.floor(rng() * GROUPS.length)]),
      (m) => m.recordBoxedIn(), (m) => m.recordTripleThreat(), (m) => m.recordSmartMove(),
      (m) => m.recordLineClears(1 + Math.floor(rng() * 3)), (m) => m.recordPanelClear(),
      (m) => m.updateMaxCombo(Math.floor(rng() * 20)),
    ];
    for (let i = 0; i < 400; i++) {
      vi.advanceTimersByTime(1000 + Math.floor(rng() * 1e6));
      const event = events[Math.floor(rng() * events.length)];
      const state = rng.getState();
      event(ours);
      rng.setState(state); // same random arguments for the original
      event(theirs);
      expect(a.getItem(STORAGE_KEYS.progress)).toBe(b.getItem(STORAGE_KEYS.progress));
    }
    expect(ours.data).toEqual(theirs.data);
    expect(foundOurs).toEqual(foundTheirs);
    expect(foundOurs.length).toBeGreaterThan(3);
  });

  it('sorts the Collection the same way for every sort order', () => {
    const ours = Ours.Progress(memoryStorage()), theirs = Original.Progress(memoryStorage());
    for (const [i, g] of [GROUPS[0], GROUPS[3], GROUPS[0], GROUPS[4], GROUPS[1]].entries()) {
      vi.advanceTimersByTime(60_000 * (i + 1));
      ours.recordMatch(g); theirs.recordMatch(g);
    }
    for (const sortBy of ['count', 'date', 'name']) expect(ours.getSortedGoals(sortBy)).toEqual(theirs.getSortedGoals(sortBy));
  });

  // Pins a prototype quirk kept for parity (docs/ROADMAP.md Backlog): a match whose shape
  // classifyShape doesn't recognize (here a Z) is not counted in the stats at all.
  it('does not count unrecognized shapes in totalMatches or totalCubesCleared (prototype quirk)', () => {
    const p = Ours.Progress(memoryStorage());
    p.recordMatch(GROUPS[2]);
    expect(p.data.stats.totalMatches).toBe(0);
    expect(p.data.stats.totalCubesCleared).toBe(0);
  });

  it('reset clears everything and saves', () => {
    const s = memoryStorage();
    const p = Ours.Progress(s);
    p.recordMatch(GROUPS[0]);
    p.reset();
    expect(p.data).toEqual(p.getDefaultData());
    expect(JSON.parse(s.getItem(STORAGE_KEYS.progress))).toEqual(p.data);
  });
});
