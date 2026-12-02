#!/usr/bin/env node
/**
 * Capture golden fixtures from the frozen prototype (roadmap step 1.1).
 *
 *   npm run fixtures:capture            write tests/fixtures/original/seed-<seed>.json
 *   npm run fixtures:capture -- --check re-capture and compare; exit 1 on any difference
 *
 * For every seed × settings case it loads original/boxed-in.html offline, then plays
 * MOVES_PER_CASE moves. After each move it records the board, score, game RNG state and
 * combo level. Moves are picked by a separate mulberry32 stream (never the game's), and
 * prefer swaps that make a match so that chains, gravity and refills get exercised.
 * Only the original is ever captured; the refactor is checked against these files by
 * tests/e2e/parity.spec.js.
 */
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  SEEDS, SETTINGS_MATRIX, caseId, loadGame, playMove, prepareGame,
  readProgress, readState, useOfflineAssets,
} from '../tests/e2e/driver.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ORIGINAL_URL = pathToFileURL(`${ROOT}original/boxed-in.html`).href;
const OUT_DIR = `${ROOT}tests/fixtures/original`;
const MOVES_PER_CASE = 40;
const MATCH_MOVE_ODDS = 0.8;   // chance of preferring a matching swap when one exists
const MAX_PROBES = 300;        // matching candidates tested per move (bounds free-swap mode)
const CONCURRENCY = 6;

/**
 * Pick the next move inside the original page, using its own rules and helpers.
 * Read-only: candidate swaps are probed by exchanging colorKey and swapping back.
 */
async function chooseMove(page, pickState) {
  return page.evaluate(({ pickState, odds, maxProbes }) => {
    /* global mulberry32, logicalCubes, swapMode, canSwapMoore, canSwapVonNeumann, findMatches */
    const pick = mulberry32(pickState);
    const board = logicalCubes.filter((c) => !c.isDying && c.matchPhase === 0);
    const legal = (a, b) => (swapMode === 'free' ? true
      : swapMode === 'moore' ? canSwapMoore(a, b) : canSwapVonNeumann(a, b));
    const pairs = [];
    for (let i = 0; i < board.length; i++) {
      for (let j = i + 1; j < board.length; j++) {
        const a = board[i], b = board[j];
        if (a.colorKey !== b.colorKey && legal(a, b)) pairs.push([a, b]);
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
        [a.colorKey, b.colorKey] = [b.colorKey, a.colorKey];
        const found = findMatches().length > 0;
        [a.colorKey, b.colorKey] = [b.colorKey, a.colorKey];
        if (found) { chosen = [a, b]; matches = true; break; }
      }
    }
    const ref = (c) => ({ plane: c.plane, gx: c.gridX, gy: c.gridY, gz: c.gridZ });
    return { move: { c1: ref(chosen[0]), c2: ref(chosen[1]) }, matches, pickState: pick.getState() };
  }, { pickState, odds: MATCH_MOVE_ODDS, maxProbes: MAX_PROBES });
}

async function captureCase(browser, seed, settings) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await useOfflineAssets(page);
    await prepareGame(page, { seed, settings });
    await loadGame(page, ORIGINAL_URL);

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

/** Pretty JSON with one line per step, so fixture diffs stay readable. */
function formatFile(file) {
  const { cases, ...head } = file;
  const headJson = JSON.stringify(head, null, 2).slice(0, -2);
  const caseJson = cases.map((c) => {
    const { steps, ...rest } = c;
    const restJson = JSON.stringify(rest, null, 2).slice(0, -2).replace(/^/gm, '    ');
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

async function main() {
  const check = process.argv.includes('--check');
  const browser = await chromium.launch();
  const started = Date.now();
  let failed = false;
  try {
    await mkdir(OUT_DIR, { recursive: true });
    for (const seed of SEEDS) {
      const cases = await runPool(SETTINGS_MATRIX.map((s) => () => captureCase(browser, seed, s)), CONCURRENCY);
      const text = formatFile({
        format: 1,
        source: 'original/boxed-in.html',
        note: 'Generated by scripts/capture-fixtures.js. Do not edit by hand. Board: 75 chars = left, right, floor faces; A-H = red green blue yellow magenta orange gray cyan; . = empty.',
        seed,
        movesPerCase: MOVES_PER_CASE,
        cases,
      });
      const path = `${OUT_DIR}/seed-${seed}.json`;
      if (check) {
        const existing = await readFile(path, 'utf8').catch(() => null);
        const same = existing === text;
        failed ||= !same;
        console.log(`${same ? 'same     ' : 'DIFFERENT'} ${path}`);
      } else {
        await writeFile(path, text);
        const matching = cases.reduce((n, c) => n + c.matchingMoves, 0);
        console.log(`wrote ${path}: ${cases.length} cases, ${matching}/${cases.length * MOVES_PER_CASE} matching moves`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
