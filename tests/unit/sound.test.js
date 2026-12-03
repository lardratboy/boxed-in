import { describe, it, expect } from 'vitest';
import { RetroSoundManager } from '../../src/audio/sound-manager.js';
import { SOUND_DEFS } from '../../src/audio/sound-defs.js';
import { connectSounds } from '../../src/audio/game-sounds.js';
import { Emitter, EVENTS } from '../../src/game/events.js';
import { SettingsManager } from '../../src/persistence/settings.js';
import { manualClock } from './manual-clock.js';
import { loadOriginalClass, loadOriginalConst, memoryStorage } from './original-source.js';

/**
 * A Web Audio stand-in that logs every node created and every call made on one, with the
 * clock time, so two synths can be compared note for note.
 */
function fakeAudio(log, clock, { state = 'running' } = {}) {
  let ids = 0;
  const param = (node, name) => {
    const p = { value: 0 };
    for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) {
      p[m] = (...args) => log.push([clock.now, node.id, `${name}.${m}`, ...args]);
    }
    return new Proxy(p, { set: (t, k, v) => { log.push([clock.now, node.id, `${name}.${String(k)}=`, v]); t[k] = v; return true; } });
  };
  const node = (kind) => {
    const n = { id: `${kind}${ids++}` };
    log.push([clock.now, n.id, 'create']);
    n.connect = (dest) => log.push([clock.now, n.id, 'connect', dest.id]);
    n.start = (...a) => log.push([clock.now, n.id, 'start', ...a]);
    n.stop = (...a) => log.push([clock.now, n.id, 'stop', ...a]);
    return n;
  };
  return class FakeAudioContext {
    constructor() {
      this.state = state;
      this.destination = { id: 'destination' };
      log.push([clock.now, 'ctx', 'create', state]);
    }
    get currentTime() { return clock.now / 1000; }
    resume() { log.push([clock.now, 'ctx', 'resume']); this.state = 'running'; }
    createGain() { const n = node('gain'); n.gain = param(n, 'gain'); return n; }
    createOscillator() {
      const n = node('osc');
      n.frequency = param(n, 'frequency');
      return new Proxy(n, { set: (t, k, v) => { log.push([clock.now, n.id, `${String(k)}=`, v]); t[k] = v; return true; } });
    }
  };
}

/** The original class and ours, each on its own fake context and clock. */
function pair(opts = {}) {
  const make = (build) => {
    const log = [], clock = manualClock(), warnings = [];
    const AudioContextClass = opts.noAudio ? undefined : fakeAudio(log, clock, opts);
    const synth = build({ AudioContextClass, clock, warnings });
    return { synth, log, clock, warnings };
  };
  const original = make(({ AudioContextClass, clock, warnings }) => {
    const Original = loadOriginalClass('RetroSoundManager', {
      window: { AudioContext: AudioContextClass },
      setTimeout: (fn, ms) => clock.schedule(fn, ms),
      console: { warn: (m) => warnings.push(m) },
    });
    return new Original();
  });
  const ours = make(({ AudioContextClass, clock, warnings }) => {
    const realWarn = console.warn;
    console.warn = (m) => warnings.push(m);
    try {
      return new RetroSoundManager({ AudioContextClass: AudioContextClass ?? null, schedule: clock.schedule });
    } finally { console.warn = realWarn; }
  });
  return { original, ours };
}

/** Sounds added since 0.9: the original has no recipe for them. */
const SOUNDS_ADDED = ['record'];
const SOUND_DEFS_09 = SOUND_DEFS.filter((d) => !SOUNDS_ADDED.includes(d.key));

/** Every way the game calls the synth for 0.9's sounds. */
const CALLS = [
  ...['click', 'swap', 'match', 'lineClear', 'boxedIn', 'smartMove', 'invalidSwap', 'goalDiscovered'].map((m) => [m]),
  ...[0, 1, 2, 3, 7, 12].map((level) => ['combo', level]),
  ...[[], [0, 0], [30, 1], [90, 7], [120, 9]].map((args) => ['explode', ...args]),
  ...SOUND_DEFS_09.map((d) => ['preview', d.key]),
  ['preview', 'nope'],
];

function run(side, setup, [method, ...args]) {
  setup(side.synth);
  side.synth[method](...args);
  side.clock.runAll();
}

describe('RetroSoundManager matches the original (differential)', () => {
  const setups = {
    'all on': () => {},
    'master switch off': (s) => s.setEnabled(false),
    'every toggle off': (s) => SOUND_DEFS_09.forEach((d) => { s.toggles[d.key] = false; }),
    'only explode and combo off': (s) => { s.toggles.explode = false; s.toggles.combo = false; },
  };
  for (const [ctxState, extra] of [['running', {}], ['suspended', { state: 'suspended' }]]) {
    for (const [name, setup] of Object.entries(setups)) {
      it(`plays the same notes at the same times: context ${ctxState}, ${name}`, () => {
        for (const call of CALLS) {
          const { original, ours } = pair(extra);
          // Fixed in 2.3: with the master switch off, a preview plays in full, as the original
          // plays it with the switch on (the original cut it short), and the switch stays off.
          const previewWhileOff = name === 'master switch off' && call[0] === 'preview';
          run(original, previewWhileOff ? setups['all on'] : setup, call);
          run(ours, setup, call);
          expect(ours.log, JSON.stringify(call)).toEqual(original.log);
          expect([ours.synth.enabled, ours.synth.toggles])
            .toEqual([previewWhileOff ? false : original.synth.enabled, original.synth.toggles]);
        }
      });
    }
  }

  it('plays a whole sequence on one context the same way (notes overlapping in time)', () => {
    const { original, ours } = pair();
    for (const side of [original, ours]) {
      for (const [method, ...args] of CALLS) side.synth[method](...args);
      side.clock.runAll();
    }
    expect(ours.log.length).toBeGreaterThan(500);
    expect(ours.log).toEqual(original.log);
  });

  it('without Web Audio: warns, switches itself off and stays silent', () => {
    const { original, ours } = pair({ noAudio: true });
    for (const side of [original, ours]) {
      for (const [method, ...args] of CALLS) side.synth[method](...args);
      side.clock.runAll();
    }
    expect(ours.warnings).toEqual(['Web Audio API not supported']);
    expect(original.warnings).toEqual(ours.warnings);
    expect([ours.synth.enabled, ours.synth.audioContext]).toEqual([original.synth.enabled, original.synth.audioContext]);
  });

  it('previews every note of every sound while sound is off, and leaves it off (fixed in 2.3)', () => {
    for (const d of SOUND_DEFS) {
      const on = pair().ours, off = pair().ours;
      off.synth.setEnabled(false);
      for (const side of [on, off]) { side.synth.preview(d.key); side.clock.runAll(); }
      expect(off.log.length, d.key).toBeGreaterThan(0);
      expect(off.log, d.key).toEqual(on.log);
      expect(off.synth.enabled).toBe(false);
      // Ordinary play still obeys the switch, before and after a preview.
      off.log.length = 0;
      off.synth.play(d.key);
      off.clock.runAll();
      expect(off.log, d.key).toEqual([]);
    }
  });

  it('resume wakes a suspended context only', () => {
    for (const state of ['suspended', 'running']) {
      const { original, ours } = pair({ state });
      original.synth.resume(); ours.synth.resume();
      expect(ours.log).toEqual(original.log);
    }
  });
});

describe('sound definitions', () => {
  it('list the same sounds, settings keys and labels as the original, in panel order, then the ones added since', () => {
    const original = loadOriginalConst('soundDefs');
    expect(SOUND_DEFS_09.map(({ key, settingsKey, label }) => ({ key, settingsKey, label }))).toEqual(original);
    expect(SOUND_DEFS.slice(original.length).map((d) => d.key)).toEqual(SOUNDS_ADDED);
    expect(SOUND_DEFS.find((d) => d.key === 'record')).toMatchObject({ settingsKey: 'sndRecord', label: 'New Record' });
  });

  it('each have a settings default, so a fresh install has every sound on', () => {
    const synth = new RetroSoundManager({ AudioContextClass: null });
    const settings = new SettingsManager(memoryStorage({ boxedIn_settings: JSON.stringify({ soundEnabled: true }) }));
    synth.loadSettings((k) => settings.get(k));
    expect(synth.enabled).toBe(true);
    expect(Object.values(synth.toggles)).toEqual(SOUND_DEFS.map(() => true));
  });

  it('loadSettings turns off exactly the sounds saved as off, and applies the master switch', () => {
    const synth = new RetroSoundManager({ AudioContextClass: null });
    const saved = { soundEnabled: false, sndMatch: false, sndBoxedIn: false, sndSwap: undefined };
    synth.loadSettings((k) => saved[k]);
    expect(synth.enabled).toBe(false);
    expect(Object.keys(synth.toggles).filter((k) => !synth.toggles[k])).toEqual(['match', 'boxedIn']);
  });
});

describe('the New Record sound (2.7)', () => {
  it('plays a fanfare of rising notes, unless its toggle or the master switch is off', () => {
    const play = (setup) => {
      const { ours } = pair();
      setup(ours.synth);
      ours.synth.record();
      ours.clock.runAll();
      return ours.log.filter((e) => e[2] === 'frequency.setValueAtTime').map((e) => e[3]);
    };
    expect(play(() => {})).toEqual([523, 659, 784, 1047, 1047, 1319, 1568]);
    expect(play((s) => { s.toggles.record = false; })).toEqual([]);
    expect(play((s) => s.setEnabled(false))).toEqual([]);
  });

  it('is on for a 0.9 save, which has no sndRecord', () => {
    const synth = new RetroSoundManager({ AudioContextClass: null });
    const settings = new SettingsManager(memoryStorage({ boxedIn_settings: JSON.stringify({ soundEnabled: true, sndMatch: false }) }));
    synth.loadSettings((k) => settings.get(k));
    expect(synth.toggles.record).toBe(true);
  });
});

describe('connectSounds', () => {
  function wired() {
    const events = new Emitter();
    const calls = [];
    const sound = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
    connectSounds(events, sound);
    return { events, calls };
  }

  it('maps each turn event to its sound', () => {
    const { events, calls } = wired();
    const on = { interacted: true, replaying: false };
    events.emit(EVENTS.SELECT, { cube: {} });
    events.emit(EVENTS.SWAP_REJECTED, {});
    events.emit(EVENTS.SWAP, { ...on });
    events.emit(EVENTS.ROUND, { comboLevel: 1, ...on });
    events.emit(EVENTS.ROUND, { comboLevel: 4, ...on });
    events.emit(EVENTS.CUBE_POP, { groupIndex: 2, index: 3, ...on });
    for (const type of ['boxedIn', 'tripleThreat', 'smartMove', 'lineClear', 'panelClear']) events.emit(EVENTS.BONUS, { type, ...on });
    events.emit(EVENTS.SCORE, { score: 1 });
    events.emit(EVENTS.CHAIN_END, { comboLevel: 4, ...on });
    expect(calls).toEqual([
      ['click'], ['invalidSwap'], ['swap'], ['match'], ['combo', 4], ['explode', 90, 2],
      ['boxedIn'], ['combo', 3], ['smartMove'], ['lineClear'], ['lineClear'],
    ]);
  });

  it('keeps match, pop and bonus sounds quiet until the first click, but not during replay', () => {
    for (const [flags, expected] of [
      [{ interacted: false, replaying: false }, [['swap']]],
      [{ interacted: true, replaying: true }, [['swap'], ['match'], ['explode', 0, 0], ['boxedIn']]],
    ]) {
      const { events, calls } = wired();
      events.emit(EVENTS.SWAP, flags);
      events.emit(EVENTS.ROUND, { comboLevel: 1, ...flags });
      events.emit(EVENTS.CUBE_POP, { groupIndex: 0, index: 0, ...flags });
      events.emit(EVENTS.BONUS, { type: 'boxedIn', ...flags });
      expect(calls).toEqual(expected);
    }
  });
});
