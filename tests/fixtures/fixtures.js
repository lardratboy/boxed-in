/**
 * Shared access to the golden fixtures (tests/fixtures/golden/seed-*.json, written by
 * scripts/capture-fixtures.js), for both the browser parity test and the Node one. The same
 * folder holds the e2e tours' recordings (tests/e2e/golden.js) and replay-0.9.json.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The game's own letter symbols (colorLetters in the original); '.' = empty cell. */
export const COLOR_CODES = {
  red: 'A', green: 'B', blue: 'C', yellow: 'D',
  magenta: 'E', orange: 'F', gray: 'G', cyan: 'H',
};

/** @param {(string|null)[]} snapshot  a board snapshot (75 color keys or null) */
export function encodeBoard(snapshot) {
  return snapshot.map((k) => (k === null ? '.' : COLOR_CODES[k] ?? '?')).join('');
}

const DIR = fileURLToPath(new URL('./golden/', import.meta.url));

/** Every fixture file (seed-*.json), parsed, in filename order. */
export function loadFixtures() {
  return readdirSync(DIR)
    .filter((f) => /^seed-\d+\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(DIR + f, 'utf8')));
}
