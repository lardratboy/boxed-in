import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ColorManager, DEFAULT_COLOR_MAP } from '../../src/persistence/colors.js';
import { Progress } from '../../src/persistence/progress.js';
import { SettingsManager, loadEffects } from '../../src/persistence/settings.js';
import { STORAGE_KEYS } from '../../src/persistence/storage.js';
import { mulberry32 } from '../../src/core/rng.js';
import { levelFor } from '../../src/core/levels.js';
import { COLOR_KEYS } from '../../src/config.js';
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
      families: 'boxedIn_families', // new in 2.4
    });
  });
});

/** Settings added since 0.9, with their defaults. The original knows nothing of them. */
const SETTINGS_ADDED = { howToPlaySeen: false, sndRecord: true, cubeStyle: 'classic', starfieldStyle: 'classic', reduceMotion: 'auto' };
/** Settings 0.9 saved that the game has dropped (2.9: flairEnabled, never used). */
const SETTINGS_REMOVED = ['flairEnabled'];
const without = (data, keys) => Object.fromEntries(Object.entries(data).filter(([k]) => !keys.includes(k)));
const without09 = (data) => without(data, Object.keys(SETTINGS_ADDED));
/** What the game loads from what the original loads: the removed settings dropped. */
const asLoadedByUs = (data) => without(data, SETTINGS_REMOVED);

describe('SettingsManager loads what the original loads', () => {
  const cases = {
    'nothing saved': undefined,
    // Every key 0.9 saved, flairEnabled included.
    'a full save': JSON.stringify({ ...Original.Settings(memoryStorage()).data, swapMode: 'free', minMatchSize: 3, sndSwap: false, flairEnabled: true }),
    'an older save missing newer keys': JSON.stringify({ soundEnabled: false, usingNumbers: true, swapMode: 'neumann', minMatchSize: 5, colorCount: 8 }),
    'unknown extra keys': JSON.stringify({ futureThing: 1, colorCount: 7 }),
    'corrupt JSON': '{"soundEnabled": tru',
    'JSON null': 'null',
  };
  it.each(Object.entries(cases))('%s (settings added since 0.9 load their defaults, and removed ones are dropped)', (_, saved) => {
    const k = STORAGE_KEYS.settings;
    const ours = Ours.Settings(store(k, saved)).data;
    expect(without09(ours)).toEqual(asLoadedByUs(Original.Settings(store(k, saved)).data));
    expect(ours).toMatchObject(SETTINGS_ADDED);
    for (const key of SETTINGS_REMOVED) expect(ours).not.toHaveProperty(key);
  });

  it('writes what the original reads, and the other way round', () => {
    const a = memoryStorage();
    const ours = Ours.Settings(a);
    ours.set('colorCount', 8); ours.set('flairStarfield', false);
    // The original keeps keys it does not know, and gives flairEnabled its default.
    expect(Original.Settings(a).data).toEqual({ ...ours.data, flairEnabled: false });
    const b = memoryStorage();
    const theirs = Original.Settings(b);
    theirs.set('swapMode', 'free'); theirs.set('sndCombo', false);
    expect(Ours.Settings(b).data).toEqual({ ...asLoadedByUs(theirs.data), ...SETTINGS_ADDED });
    expect(b.getItem(STORAGE_KEYS.settings)).toBe(JSON.stringify(theirs.data));
  });

  it('drops flairEnabled from a 0.9 save: the next save leaves it out and keeps everything else (2.9)', () => {
    const k = STORAGE_KEYS.settings;
    const saved09 = { ...Original.Settings(memoryStorage()).data, flairEnabled: true, flairSpinningCubes: true, colorCount: 8 };
    const a = store(k, JSON.stringify(saved09));
    const ours = Ours.Settings(a);
    expect(ours.get('flairEnabled')).toBeUndefined();
    expect(a.getItem(k)).toBe(JSON.stringify(saved09)); // loading alone writes nothing
    ours.set('sndSwap', false);
    const written = JSON.parse(a.getItem(k));
    expect(written).not.toHaveProperty('flairEnabled');
    expect(written).toEqual({ ...without(saved09, ['flairEnabled']), sndSwap: false, ...SETTINGS_ADDED });
    // The Effects object has no `enabled` any more; the spinning cubes choice is still loaded.
    const effects = loadEffects(ours);
    expect(effects).not.toHaveProperty('enabled');
    expect(effects.spinningCubes).toBe(true);
  });

  it('keeps howToPlaySeen once it is set (2.6)', () => {
    const a = memoryStorage();
    Ours.Settings(a).set('howToPlaySeen', true);
    expect(Ours.Settings(a).get('howToPlaySeen')).toBe(true);
    expect(Original.Settings(a).data.howToPlaySeen).toBe(true);
  });
});

describe('ColorManager loads what the original loads', () => {
  const cases = {
    'nothing saved': undefined,
    'customized colors': JSON.stringify({ colors: { ...DEFAULT_COLOR_MAP, red: 0x123456, cyan: 0xabcdef } }),
    'corrupt JSON': '{"colors":',
    // A partial or invalid map is where 2.3 parts from the original: see below.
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

describe('ColorManager survives bad saved colors (fixed in 2.3)', () => {
  const load = (colors) => new ColorManager(store(STORAGE_KEYS.colors, JSON.stringify({ colors }))).data.colors;
  const defaultsWith = (changes) => ({ ...new ColorManager(memoryStorage()).data.colors, ...changes });

  it('keeps the saved colors, in their saved order (the play order), and adds missing ones after them', () => {
    const colors = load({ cyan: 0x111111, red: 0x222222 });
    expect(Object.keys(colors).slice(0, 2)).toEqual(['cyan', 'red']);
    expect(colors).toEqual(defaultsWith({ cyan: 0x111111, red: 0x222222 }));
    expect(Object.keys(colors).sort()).toEqual([...COLOR_KEYS].sort());
  });

  it('loads a color that is not 0x000000-0xFFFFFF as its default, in its place, and drops unknown keys', () => {
    const markup = '#f00" onerror="alert(1)';
    const colors = load({ red: markup, green: 1.5, blue: -1, yellow: 0x1000000, magenta: null, pink: 0x123456, gray: 0 });
    expect(colors).toEqual(defaultsWith({ gray: 0 }));
    expect(Object.keys(colors).slice(0, 5)).toEqual(['red', 'green', 'blue', 'yellow', 'magenta']);
  });

  it('loads the defaults when the saved colors are not a map', () => {
    for (const colors of [null, 'red', 7, []]) expect(load(colors)).toEqual(defaultsWith({}));
  });

  it('save() reports a storage error instead of throwing (the Colors panel Apply button)', () => {
    const storage = memoryStorage();
    storage.setItem = () => { throw new Error('QuotaExceededError'); };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const colors = new ColorManager(storage);
    colors.setColor('red', 0x010101);
    expect(() => colors.save()).not.toThrow();
    expect(() => colors.reset()).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

// Cubes for recordMatch: a few shapes on one face, plus groups spanning faces.
const floor = (x, z) => ({ plane: 'floor', gridX: x, gridY: -1, gridZ: z });
const left = (y, z) => ({ plane: 'left', gridX: -1, gridY: y, gridZ: z });
const right = (x, y) => ({ plane: 'right', gridX: x, gridY: y, gridZ: -1 });
const GROUPS = [
  [floor(0, 0), floor(1, 0), floor(2, 0)],                          // line-3
  [floor(0, 0), floor(1, 0), floor(2, 0), floor(1, 1)],             // t-shape
  [floor(0, 0), floor(1, 0), floor(1, 1), floor(2, 1)],             // Z: 0.9 did not count it at all
  [floor(0, 0), floor(1, 0), floor(0, 1), floor(1, 1)],             // square
  [left(0, 0), floor(0, 0), floor(0, 1)],                            // bridge
  [floor(0, 0), floor(0, 1), floor(0, 2), floor(0, 3), floor(0, 4), floor(1, 4)], // 6 cells: 0.9's blob
  [left(0, 0), right(0, 0), floor(0, 0)],                            // trifecta
];
const AWARD_KEYS = ['bridge', 'trifecta', 'panel-clear'];
/**
 * Stats added since 0.9, with their defaults: the personal records (2.7) and the level (2.8). The
 * original knows nothing of them. (A save's level is the one its lifetime score has earned.)
 */
const STATS_ADDED = { bestMovePoints: 0, bestMoveCubes: 0, level: 1 };
const statsAdded = (stats) => ({ ...STATS_ADDED, level: levelFor(stats?.lifetimeScore || 0) });
/** Saved progress JSON without the stats added since 0.9 (they come last, so the rest keeps its order). */
const withoutStatsAdded = (json) => {
  const data = JSON.parse(json);
  for (const k of Object.keys(STATS_ADDED)) delete data.stats[k];
  return JSON.stringify(data);
};

describe('Progress loads what the original loads', () => {
  const full = (() => {
    const p = Original.Progress(memoryStorage());
    p.recordMatch(GROUPS[0]); p.recordMatch(GROUPS[4]); p.recordBoxedIn(); p.updateMaxCombo(7); p.data.stats.lifetimeScore = 12345;
    return JSON.stringify(p.data);
  })();
  const old = JSON.parse(full);
  delete old.stats.tripleThreats; delete old.stats.panelClears; delete old.stats.lifetimeScore;
  delete old.shapes.bridge; delete old.shapes['panel-clear']; delete old.shapes.blob;
  const cases = {
    'nothing saved': undefined,
    'a full 0.9 save': full,
    'an older save missing newer stats and shapes': JSON.stringify(old),
    'a save with no shapes object (the original falls back to defaults)': JSON.stringify({ stats: {} }),
    'corrupt JSON': '{"shapes"',
  };
  // Since 2.4 the defaults hold only the awards: a missing 0.9 named shape is no longer added.
  // Since 2.7 every save gets the personal records the original does not have, at 0.
  it.each(Object.entries(cases))('%s, apart from the named shapes it lacks and the records it never kept', (_, saved) => {
    const k = STORAGE_KEYS.progress;
    const ours = Ours.Progress(store(k, saved)).data, theirs = Original.Progress(store(k, saved)).data;
    let savedShapes;
    try { savedShapes = JSON.parse(saved).shapes; } catch { /* nothing saved, or corrupt: defaults */ }
    const keep = new Set([...AWARD_KEYS, ...Object.keys(savedShapes ?? {})]);
    const expected = {
      ...theirs,
      shapes: Object.fromEntries(Object.entries(theirs.shapes).filter(([key]) => keep.has(key))),
      stats: { ...theirs.stats, ...statsAdded(theirs.stats) },
    };
    expect(ours).toEqual(expected);
  });

  it('keeps the 0.9 named shapes of a save as they are, and saves them back', () => {
    const s = store(STORAGE_KEYS.progress, full);
    const p = Ours.Progress(s);
    p.recordMatch(GROUPS[0]);
    const saved = JSON.parse(s.getItem(STORAGE_KEYS.progress));
    expect(saved.shapes).toEqual({ ...JSON.parse(full).shapes });
  });
});

describe('Progress records what the original records, apart from matches (2.4) and the records (2.7)', () => {
  it('for a random sequence of 400 events, with identical saved JSON (but the records) after each', () => {
    const a = memoryStorage(), b = memoryStorage();
    const foundOurs = [], foundTheirs = [];
    const ours = Ours.Progress(a, foundOurs), theirs = Original.Progress(b, foundTheirs);
    // The same starting shapes, so the saved JSON can be compared whole.
    a.setItem(STORAGE_KEYS.progress, JSON.stringify(theirs.data));
    ours.data = ours.load();
    const rng = mulberry32(5);
    const events = [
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
      expect(withoutStatsAdded(a.getItem(STORAGE_KEYS.progress))).toBe(b.getItem(STORAGE_KEYS.progress));
    }
    expect(ours.data).toEqual({ ...theirs.data, stats: { ...theirs.data.stats, ...statsAdded(theirs.data.stats) } });
    expect(foundOurs).toEqual(foundTheirs);
    expect(foundOurs).toEqual(['panel-clear']);
  });
});

describe('Progress.recordMatch (2.4)', () => {
  it('counts every match in the stats, whatever its shape (0.9 skipped the ones it did not recognize)', () => {
    const p = Ours.Progress(memoryStorage());
    for (const g of GROUPS) p.recordMatch(g);
    expect(p.data.stats.totalMatches).toBe(GROUPS.length);
    expect(p.data.stats.totalCubesCleared).toBe(GROUPS.flat().length);
  });

  it('counts a group on two walls as a Bridge and on three as a Trifecta, each announced the first time', () => {
    const found = [];
    const s = memoryStorage();
    const p = Ours.Progress(s, found);
    p.recordMatch(GROUPS[0]);
    expect(found).toEqual([]);
    p.recordMatch(GROUPS[4]); p.recordMatch(GROUPS[4]); p.recordMatch(GROUPS[6]);
    expect(found).toEqual(['bridge', 'trifecta']);
    expect(p.data.shapes.bridge).toEqual({ count: 2, firstDate: '2026-03-04T05:06:07.000Z' });
    expect(p.data.shapes.trifecta.count).toBe(1);
    expect(Object.keys(p.data.shapes)).toEqual(AWARD_KEYS);
    expect(JSON.parse(s.getItem(STORAGE_KEYS.progress))).toEqual(p.data);
  });

  it('counts a panel clear as before', () => {
    const found = [];
    const p = Ours.Progress(memoryStorage(), found);
    p.recordPanelClear(); p.recordPanelClear();
    expect(p.data.shapes['panel-clear'].count).toBe(2);
    expect(p.data.stats.panelClears).toBe(2);
    expect(found).toEqual(['panel-clear']);
  });

  it('reset clears everything and saves', () => {
    const s = memoryStorage();
    const p = Ours.Progress(s);
    p.recordMatch(GROUPS[4]);
    p.reset();
    expect(p.data).toEqual(p.getDefaultData());
    expect(JSON.parse(s.getItem(STORAGE_KEYS.progress))).toEqual(p.data);
  });
});
