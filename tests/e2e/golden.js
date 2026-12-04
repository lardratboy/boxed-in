/**
 * Recorded expectations for the e2e tours (ui-parity, replay-parity), saved-data's Collection and,
 * since 2.10, render-parity's frames (a hash per frame; that test compares with the original itself).
 * A tour plays the game and collects what it showed at every step; the test compares that with a
 * reference:
 *
 *   (default)          tests/fixtures/golden/<name>.json, recorded from the game itself
 *   REFERENCE=original the same tour played live on the frozen original (the Phase 1 check;
 *                      it holds until a step changes what the tour sees on purpose)
 *   UPDATE_GOLDEN=1    record this run of the game as the new golden file
 *
 * Re-record only in a PR that changes what the tour sees on purpose, and say why in the
 * decision log (CLAUDE.md, Phase 2 rules); review the file's diff like code.
 *
 * Two things keep the files small and their diffs readable; the test picks the keys:
 *  - `share`: big values that repeat from step to step (panel HTML, localStorage) are stored
 *    once in a `shared` table and referenced as {"$shared": n};
 *  - `delta`: a step's object under one of these keys lists only the entries that changed since
 *    the previous step, as {"$delta": {...}}.
 * Steps are `result.steps`, an array of [label, snapshot]; a recording without steps has none.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../fixtures/golden/', import.meta.url));

/** Store each step's `delta` keys as the entries changed since the previous step. */
function toDeltas(value, delta) {
  if (!delta.length || !Array.isArray(value.steps)) return value;
  const last = {};
  const steps = value.steps.map(([label, snap]) => {
    if (!snap || typeof snap !== 'object') return [label, snap];
    const out = { ...snap };
    for (const k of delta) {
      if (!(k in snap)) continue;
      if (k in last) {
        out[k] = { $delta: Object.fromEntries(Object.entries(snap[k]).filter(([id, v]) => JSON.stringify(v) !== JSON.stringify(last[k][id]))) };
      }
      last[k] = snap[k];
    }
    return [label, out];
  });
  return { ...value, steps };
}

function fromDeltas(value) {
  if (!Array.isArray(value.steps)) return value;
  const last = {};
  const steps = value.steps.map(([label, snap]) => {
    if (!snap || typeof snap !== 'object') return [label, snap];
    const out = { ...snap };
    for (const [k, v] of Object.entries(snap)) {
      if (v && typeof v === 'object' && '$delta' in v) out[k] = { ...last[k], ...v.$delta };
      if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) last[k] = out[k];
    }
    return [label, out];
  });
  return { ...value, steps };
}

/** Replace the values of `share` keys (anywhere) with references into a table. */
function pack(value, share) {
  const shared = [], index = new Map();
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      if (!share.includes(k)) return [k, walk(x)];
      const json = JSON.stringify(x);
      if (!index.has(json)) { index.set(json, shared.length); shared.push(x); }
      return [k, { $shared: index.get(json) }];
    }));
  };
  return { shared, value: walk(value) };
}

function unpack({ shared, value }) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    if ('$shared' in v) return structuredClone(shared[v.$shared]);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
  };
  return walk(value);
}

/** One shared value or step per line, so a diff points at what changed. */
function format(name, packed) {
  const lines = (arr) => arr.map((x) => `    ${JSON.stringify(x)}`).join(',\n');
  const { steps, ...rest } = packed.value;
  const fields = [
    ...(steps ? [`    "steps": [\n${lines(steps)}\n    ]`] : []),
    ...Object.entries(rest).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`),
  ];
  return `{
  "name": ${JSON.stringify(name)},
  "note": "Recorded from the game by UPDATE_GOLDEN=1 (tests/e2e/golden.js). Do not edit by hand.",
  "shared": [
${lines(packed.shared)}
  ],
  "result": {
${fields.join(',\n')}
  }
}
`;
}

/**
 * What the game's run (`ours`) must equal.
 * @template T
 * @param {string} name  golden file name, without .json
 * @param {T & { steps?: unknown[] }} ours  this run of the game
 * @param {() => Promise<T>} runOriginal  the same tour on the original, for REFERENCE=original
 * @param {{ share?: string[], delta?: string[] }} [opts]
 * @returns {Promise<T>}
 */
export async function reference(name, ours, runOriginal, { share = [], delta = [] } = {}) {
  const path = `${DIR}${name}.json`;
  if (process.env.UPDATE_GOLDEN) {
    const packed = pack(toDeltas(ours, delta), share);
    writeFileSync(path, format(name, packed));
    // The file must read back as exactly this run.
    const back = JSON.parse(readFileSync(path, 'utf8'));
    if (JSON.stringify(fromDeltas(unpack({ shared: back.shared, value: back.result }))) !== JSON.stringify(ours)) {
      throw new Error(`${path} does not read back as the run it recorded`);
    }
    console.log(`recorded ${path}`);
    return ours;
  }
  if (process.env.REFERENCE === 'original') return runOriginal();
  const file = JSON.parse(readFileSync(path, 'utf8'));
  return fromDeltas(unpack({ shared: file.shared, value: file.result }));
}

/** True when the reference is the live original (some checks only make sense against it). */
export const againstOriginal = () => process.env.REFERENCE === 'original';
