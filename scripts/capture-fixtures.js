#!/usr/bin/env node
/**
 * Capture the golden fixtures: the game's board, score, RNG state and combo level after
 * every move of a fixed set of games. Fixtures are the record of how the game plays; parity
 * tests (tests/e2e/parity.spec.js, tests/unit/parity.test.js) require the game to match them.
 *
 *   npm run fixtures:capture                       capture from the game (/index.html), write
 *                                                  tests/fixtures/golden/seed-<seed>.json
 *   npm run fixtures:capture -- --check            re-capture and compare; exit 1 on any difference
 *   npm run fixtures:capture -- --target original  capture from the frozen prototype instead
 *
 * Re-capture only in a PR that changes gameplay on purpose, and say why in the decision log
 * (CLAUDE.md, Phase 2 rules). The fixtures were first captured from the original (step 1.1);
 * the game reproduced them exactly, and from step 2.1 they are captured from the game.
 * `--check --target original` shows whether the original still plays the same way.
 *
 * For every seed × settings case it loads the page offline through a Vite dev server (so the
 * dev-only test hook is present), then plays MOVES_PER_CASE moves. Moves are picked by a
 * separate mulberry32 stream (never the game's), and prefer swaps that make a match so that
 * chains, gravity and refills get exercised. The picking runs in the page through the test
 * hook (cubes, canSwap, wouldMatch), the same on both targets.
 */
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { mulberry32 } from '../src/core/rng.js';
import {
  SEEDS, SETTINGS_MATRIX, caseId, loadGame, playMove, prepareGame,
  readProgress, readState, useOfflineAssets,
} from '../tests/e2e/driver.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TARGETS = { game: 'index.html', original: 'original/boxed-in.html' };
const OUT_DIR = `${ROOT}tests/fixtures/golden`;
const MOVES_PER_CASE = 40;
const MATCH_MOVE_ODDS = 0.8;   // chance of preferring a matching swap when one exists
const MAX_PROBES = 300;        // matching candidates tested per move (bounds free-swap mode)
const CONCURRENCY = 6;

/**
 * Pick the next move inside the page, through the test hook. Read-only: wouldMatch puts the
 * board back as it was. The candidate order is the game's own cube order.
 */
async function chooseMove(page, pickState) {
  return page.evaluate(({ pickState, odds, maxProbes, rngSource }) => {
    // eslint-disable-next-line no-eval
    const pick = eval(`(${rngSource})`)(pickState);
    const h = window.__boxedIn;
    const board = h.cubes();
    const pairs = [];
    for (let i = 0; i < board.length; i++) {
      for (let j = i + 1; j < board.length; j++) {
        const a = board[i], b = board[j];
        if (a.colorKey !== b.colorKey && h.canSwap(a, b)) pairs.push([a, b]);
      }
    }
    for (let i = pairs.length - 1; i > 0; i--) {
      const j = Math.floor(pick() * (i + 1));
      [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
    }
    let chosen = pairs[0];
    let matches = false;
    if (pick() < odds) {
      for (const [a, b] of pairs.slice(0, maxProbes)) {
        if (h.wouldMatch(a, b)) { chosen = [a, b]; matches = true; break; }
      }
    }
    const ref = (c) => ({ plane: c.plane, gx: c.gx, gy: c.gy, gz: c.gz });
    return { move: { c1: ref(chosen[0]), c2: ref(chosen[1]) }, matches, pickState: pick.getState() };
  }, { pickState, odds: MATCH_MOVE_ODDS, maxProbes: MAX_PROBES, rngSource: mulberry32.toString() });
}

async function captureCase(browser, url, seed, settings) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await useOfflineAssets(page);
    await prepareGame(page, { seed, settings });
    await loadGame(page, url);

    const initial = await readState(page);
    const steps = [];
    let pickState = (seed ^ 0x5bd1e995) >>> 0;
    let matchingMoves = 0;
    for (let i = 0; i < MOVES_PER_CASE; i++) {
      const choice = await chooseMove(page, pickState);
      pickState = choice.pickState;
      if (choice.matches) matchingMoves++;
      await playMove(page, choice.move);
      steps.push({ move: choice.move, ...(await readState(page)) });
    }
    const progress = await readProgress(page);
    if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
    return { id: caseId(seed, settings), settings, matchingMoves, initial, steps, progress };
  } finally {
    await context.close();
  }
}

/** Pretty JSON with one line per step (and per shape family), so fixture diffs stay readable. */
function formatFile(file) {
  const { cases, ...head } = file;
  const headJson = JSON.stringify(head, null, 2).slice(0, -2);
  const caseJson = cases.map((c) => {
    const { steps, ...rest } = c;
    const families = rest.progress.families;
    let restJson = JSON.stringify(rest, null, 2).slice(0, -2).replace(/^/gm, '    ');
    if (families) {
      const pretty = JSON.stringify(families, null, 2).replace(/^/gm, '        ').trimStart();
      const lines = Object.entries(families).map(([sig, f]) => `          ${JSON.stringify(sig)}: ${JSON.stringify(f)}`);
      restJson = restJson.replace(pretty, lines.length ? `{\n${lines.join(',\n')}\n        }` : '{}');
    }
    const stepLines = steps.map((s) => `        ${JSON.stringify(s)}`).join(',\n');
    return `${restJson},\n      "steps": [\n${stepLines}\n      ]\n    }`;
  }).join(',\n');
  return `${headJson},\n  "cases": [\n${caseJson}\n  ]\n}\n`;
}

async function runPool(jobs, limit) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i]();
    }
  }));
  return results;
}

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

/** The file without its `source` line, which names the target. */
const withoutSource = (text) => text.replace(/^  "source": .*\n/m, '');

async function main() {
  const check = process.argv.includes('--check');
  const target = option('target', 'game');
  if (!TARGETS[target]) throw new Error(`--target must be one of ${Object.keys(TARGETS).join(', ')}`);
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 5199, strictPort: false, open: false } });
  await server.listen();
  const url = new URL(TARGETS[target], server.resolvedUrls.local[0]).href;
  const browser = await chromium.launch();
  const started = Date.now();
  let failed = false;
  try {
    await mkdir(OUT_DIR, { recursive: true });
    for (const seed of SEEDS) {
      const cases = await runPool(SETTINGS_MATRIX.map((s) => () => captureCase(browser, url, seed, s)), CONCURRENCY);
      const text = formatFile({
        format: 1,
        source: TARGETS[target],
        note: 'Generated by scripts/capture-fixtures.js. Do not edit by hand. Board: 75 chars = left, right, floor faces; A-H = red green blue yellow magenta orange gray cyan; . = empty.',
        seed,
        movesPerCase: MOVES_PER_CASE,
        cases,
      });
      const path = `${OUT_DIR}/seed-${seed}.json`;
      if (check) {
        const existing = await readFile(path, 'utf8').catch(() => null);
        const same = existing !== null && withoutSource(existing) === withoutSource(text);
        failed ||= !same;
        console.log(`${same ? 'same     ' : 'DIFFERENT'} ${path} (captured from ${TARGETS[target]})`);
      } else {
        await writeFile(path, text);
        const matching = cases.reduce((n, c) => n + c.matchingMoves, 0);
        console.log(`wrote ${path} from ${TARGETS[target]}: ${cases.length} cases, ${matching}/${cases.length * MOVES_PER_CASE} matching moves`);
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
