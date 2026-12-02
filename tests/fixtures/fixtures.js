/**
 * Shared access to the golden fixtures captured from the original
 * (scripts/capture-fixtures.js), for both the browser parity test and the Node one.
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

const DIR = fileURLToPath(new URL('./original/', import.meta.url));

/** Every fixture file, parsed, in filename order. */
export function loadFixtures() {
  return readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(DIR + f, 'utf8')));
}
