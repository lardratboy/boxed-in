import { describe, it, expect } from 'vitest';
import { mulberry32, shuffle } from '../../src/core/rng.js';
import { loadOriginalFunction } from './original-source.js';

const originalMulberry32 = loadOriginalFunction('mulberry32');
const SEEDS = [0, 1, 1000, 1733140800000, 4242424242, -5, 2 ** 31, Number.MAX_SAFE_INTEGER];

describe('mulberry32', () => {
  it.each(SEEDS)('matches the original stream and state for seed %s', (seed) => {
    const ours = mulberry32(seed), theirs = originalMulberry32(seed);
    expect(ours.getState()).toBe(theirs.getState());
    for (let i = 0; i < 2000; i++) {
      expect(ours()).toBe(theirs());
      expect(ours.getState()).toBe(theirs.getState());
    }
  });

  it('yields floats in [0, 1)', () => {
    const rng = mulberry32(1000);
    for (let i = 0; i < 10_000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('resumes from a saved state (how replays restore the stream)', () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 10; i++) rng();
    const saved = rng.getState();
    const expected = [rng(), rng(), rng()];
    rng.setState(saved);
    expect([rng(), rng(), rng()]).toEqual(expected);
    expect(mulberry32(saved)()).toBe(expected[0]); // a fresh generator from the state agrees
  });
});

describe('shuffle', () => {
  it.each([0, 1, 2, 5, 8])('matches the original fisherYatesShuffle for %i items', (n) => {
    const items = Array.from({ length: n }, (_, i) => `k${i}`);
    for (const seed of SEEDS) {
      const theirRng = originalMulberry32(seed);
      const original = loadOriginalFunction('fisherYatesShuffle', { gameRandom: () => theirRng() });
      const ourRng = mulberry32(seed);
      for (let round = 0; round < 20; round++) {
        expect(shuffle(items, ourRng)).toEqual(original(items));
        expect(ourRng.getState()).toBe(theirRng.getState());
      }
    }
  });

  it('makes exactly n - 1 random calls and returns a permutation without mutating', () => {
    for (const n of [0, 1, 2, 6, 8]) {
      const items = Array.from({ length: n }, (_, i) => i);
      let calls = 0;
      const rng = mulberry32(7);
      const out = shuffle(items, () => { calls++; return rng(); });
      expect(calls).toBe(Math.max(0, n - 1));
      expect([...out].sort((a, b) => a - b)).toEqual(items);
      expect(items).toEqual(Array.from({ length: n }, (_, i) => i));
    }
  });
});
