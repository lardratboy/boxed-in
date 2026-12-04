# Boxed In

A 3D match game played on three 5×5 walls (left, right, floor) that meet at a corner.
The player swaps neighboring cubes, including across the edges where walls meet, to make
groups of N or more cubes of the same color. Cleared cubes are replaced by cubes that slide in from the far
edge, and chain reactions build combos.

## Where things are

- `original/boxed-in.html`: the prototype (build 0.9). It is one 4,000-line file that loads three.js r128 from a CDN
  (the tests serve it from the dev dependency `three-r128`, since the game moved to the current three.js in 2.10).
  **It is frozen.** Never edit it. Since step 2.1 the tests check the game against recordings of the game itself
  (`tests/fixtures/golden/`); the original stays available as a reference (`REFERENCE=original`, `--target original`).
- `original/shapecollector.html`: a second prototype by the user, a flat 8×8 shape collector. It was the reference for
  step 2.4's open-ended Collection: shape families, color and orientation bits. It is frozen too, and no build or test uses it.
- `index.html` + `src/`: the game, split into modules in Phase 1 (tag `v0.9.0-modular`). `src/main.js` is the entry point and
  wires everything together; `src/styles/index.css` imports the CSS in cascade order.
- `docs/ROADMAP.md`: the work queue. It holds the phases, numbered steps with checkboxes, a backlog of bugs and ideas, and the decision log.

## How we work

1. At the start of a session, read `docs/ROADMAP.md` and pick the first unchecked step in the current phase.
   If the user asks for something else, do that instead, and add it to the roadmap if it is more than trivial.
2. Each step gets its own branch (`refactor/<slug>`, `feat/<slug>` or `fix/<slug>`) and its own PR into `main`.
   `main` must stay playable at every commit.
3. Before you commit, check that `npm run build` and `npm test` pass (run the build first: unit tests never load `src/main.js`, so a mistake in the wiring only shows up in the build and the e2e tests). For any change people can see or hear, run the game (`npm run dev`) and check it.
4. Finish a step in the same PR: tick its box in `docs/ROADMAP.md`, and add a line to the
   decision log for any decision the user should know about.
5. If you find a bug or idea outside the current step, add it to the roadmap Backlog and leave it unfixed for now.
6. Commit messages are in the imperative and start with the step id, e.g.
   `1.3: extract adjacency rules into core/adjacency.js`.
7. Open the PR and stop. Merge only when the user says so. "Merge" means squash-merge (`gh pr merge --squash
   --delete-branch`), so each roadmap step is one commit on `main`, then delete the local branch and sync `main`.
8. After writing tests for a step, do a mutation check: plant 3 or 4 realistic bugs in the new code one at a time,
   confirm that tests fail for each, restore the files (keep backups in the scratchpad and diff to prove the restore),
   and report the results in the PR.
9. Run `npm run test:e2e` (about 6 min, 6 workers) on its own. With other heavy jobs running at the same time, tests
   time out without any real failure. If a test fails, rerun it alone before you look for a bug.
10. After a global rename or substitution, grep for parameters and local variables with the same
    name that it should not have touched (in 1.5, renaming `logicalCubes` also renamed the parameter of
    `InstancedCubeRenderer.render`).

## Phase 2 rules (make it a finished game, the current phase)

Phase 1 (the refactor into modules, with behavior parity against the original) is done: tag `v0.9.0-modular`. Phase 2's
decisions (endless play, personal records, levels, a how-to-play screen, desktop and tablet on GitHub Pages) are in the roadmap.

- **Change gameplay, tuning, visuals or audio only in the step that is about it.** Anything else you find goes to the Backlog.
- **A deliberate change re-records what it changes, in the same PR**: the fixtures (`npm run fixtures:capture`) for
  gameplay, the tour and frame recordings (`UPDATE_GOLDEN=1`) for what the UI and replay tours see and what the game draws. The decision log says what changed
  and why, so the diff is reviewed rather than waved through. Any other change to a recording is a regression.
- **Side-by-side tests against the original are converted, not deleted, when a step changes what they compare.**
  `saved-data` (loading 0.9's saved data) still compares with the original live. The step that changes what loading produces
  converts it to a recording of the game, as 2.1 did for the UI and replay tours and 2.10 for `render-parity` (pixels).
  `smoke-game` keeps running on both pages.
- **The RNG call order is part of the replay format.** Refills consume the seeded mulberry32 stream in this order:
  `pickSmartColor` → `fisherYatesShuffle` → `gameRandom`, and a stuck board's reshuffle (2.15) then draws one Fisher-Yates
  shuffle of the cells per deal it tries. Replays restore `rngState` for each move. A change to which or
  how many calls are made, or to any rule that makes the same moves play out differently (refill, matching, scoring), bumps
  `REPLAY_FORMAT_VERSION` (`game/replay.js`). The game imports only replays of its own version: since 2.5, at the user's
  request, older replay files are refused rather than kept importable (nobody relies on them).
  Cosmetic randomness (particles, bonus text tilt, starfield) uses `Math.random` and must never draw from the game RNG.
- **Players' saved data keeps loading.** Keep the localStorage keys (`boxedIn_settings`, `boxedIn_colors`, `boxedIn_goals`,
  `boxedin-replay`, and `boxedIn_families` since 2.4). New fields get defaults when they are missing. Never rename or drop a field without a migration and a test
  that loads data saved by 0.9 (`tests/e2e/saved-data.spec.js` is the model).
- **Keep the replay JSON fields** (`seed, settings, moves, snapshots, scores, rngStates, maxWindow`, and `version` since 2.5)
  in that order. New fields are added after them.
- `original/boxed-in.html` stays frozen as the record of build 0.9.

## Target architecture

```
index.html                 markup only
src/
  main.js                  wires all instances together; the only module that does
  config.js                grid size, spacing, wall offset, timings, score values, speed map
  core/                    PURE logic; runs in Node under Vitest
    rng.js                 mulberry32, shuffle
    cube.js                LogicalCube
    adjacency.js           von Neumann/Moore swap rules, cross-face adjacency
    board.js               board state, create, gravity/refill, settle, snapshot/restore
    matching.js            findMatches, detectLineClears, wouldCreateMatch, pickSmartColor
    moves.js               stuck boards: whether any legal swap makes a match, and the reshuffle of a stuck board
    polyomino.js           free polyominoes: canonical signature, orientation bits
    families.js            a matched group's family across the three walls (unfold, corner families),
                           bit fields, completions, names, the 0.9 named shapes' families
    awards.js              Bridge, Trifecta, Panel Clear
    levels.js              level thresholds on the lifetime score (LEVELS in config.js)
    rewards.js             the cosmetic rewards levels unlock (palettes, cube styles, starfields), as data,
                           and the colorblind-safe palette open from level 1
    scoring.js             bonus rules (boxed in, triple threat, smart move, line, panel)
  game/
    events.js              event names and payload docs; a tiny emitter
    game-state.js          score, combo, selection, isProcessing
    turn.js                swap → match → clear → gravity → repeat (owns the timers)
    replay.js              move log, replay mode, animated replay, loading an imported replay
    new-game.js            seed from the clock, deal the board, start the replay log
  persistence/             storage.js, settings.js, colors.js, progress.js (stats, awards and personal records),
                           families.js (the shape-family Collection, boxedIn_families),
                           track-progress.js (records live play from turn events), replay-log.js (saves the move log)
  audio/                   sound-manager.js (synth), sound-defs.js (each sound's recipe + toggle),
                           game-sounds.js (turn events -> sounds)
  render/                  scene.js (renderer, lights, camera fit), cube-renderer.js,
                           particles.js, starfield.js, cube-animation.js (per-frame lerp/scale), loop.js (frame loop),
                           legacy-look.js (0.9's look on the current three.js: colors, lights, blending, shadows, bounds)
  ui/                      hud.js, bonus.js, toast.js, input.js, keyboard.js, debug.js, dom.js,
                           shape-drawing.js and collection-cards.js (the Collection's family cards),
                           replay-bar.js (also the export download and import file picker),
                           how-to-play.js (the how-to-play screen's text, as data, from the rules in play),
                           records.js (the personal-record celebration), level.js (the HUD's level bar),
                           motion.js (Reduce Motion: the choice, the system's prefers-reduced-motion, fadeInPlace),
                           escape.js (Escape closes the panel on top), scroll-fade.js (the fade under a panel's list),
                           panels/{settings,effects,sounds,colors,collection,reset,how-to-play,rewards}.js
                           (panels/context.js types the context every panel setup takes)
  styles/                  CSS split by UI area, in the original's order so the cascade is unchanged (help.css,
                           records.css, levels.css, accessibility.css, tablet.css and panels.css, added in 2.6 to 2.14, come last
                           and select only their own elements, or under body.reduce-motion or (pointer: coarse))
  dev/test-hook.js         window.__boxedIn for the e2e tests (dev builds only)
tests/
  unit/                    Vitest tests: core/, plus differential tests of game/, persistence/, audio/,
                           render/ and ui/ modules against the original's code
  fixtures/golden/         recordings of the game: fixtures (seed-*.json), tour recordings (*-tour.json),
                           and replay-0.9.json (a replay exported by the original; never changes)
  e2e/                     Playwright tests: parity + smoke
```

Dependency rules:
- `core/` has no DOM, WebGL, audio, localStorage, timers or `Math.random`. Its callers pass the RNG in.
- `game/` runs the turn flow and its timers and **emits events**. It never touches the DOM
  and never calls sound directly.
- `render/`, `audio/`, `ui/` and the progress tracking subscribe to events. Nothing in `core/` or `game/` imports from them.

## Domain cheat-sheet

World position = `grid * 1.1 + 0.5`. Each wall sits at `-0.6` on its fixed axis.

| Face  | Fixed coordinate   | Grid axes used   | Gravity pulls toward | Refill enters at |
|-------|--------------------|------------------|----------------------|------------------|
| left  | `gridX = -1`       | (gridY, gridZ)   | gridZ → 0            | far z            |
| right | `gridZ = -1`       | (gridX, gridY)   | gridX → 0            | far x            |
| floor | `gridY = -1`       | (gridX, gridZ)   | gridZ → 0            | far z            |

- Cross-face edges: left/floor meet where `left.gridY=0` and `floor.gridX=0` (same z); right/floor meet where
  `right.gridY=0` and `floor.gridZ=0` (same x); left/right meet where `left.gridZ=0` and `right.gridX=0` (same y).
- Matching always uses 4-neighbor adjacency, including across edges. The swap mode setting (4-neighbor,
  8-neighbor or free) only decides which swaps are legal.
- Cube lifecycle: `matchPhase` 0 → 1 (highlight) → 2 (inflate) → `isDying` (shrink) → removed. Only cubes
  with `matchPhase 0 && !isDying` count as being on the board.
- A board is **stuck** when no legal swap (under the swap mode) makes a match (`core/moves.js`). The turn then shows a notice
  and reshuffles it: cubes move to other cells, keeping their colors, into a board with no match and a move. A new game is
  never dealt stuck. Swaps that match nothing are still allowed, as in 0.9.
- `gameSpeed` scales every gameplay timeout (0.6 fast, 1.0 normal, 1.6 relaxed). Replay changes it temporarily.
- `hasUserInteracted` stays false until the first click, so the auto-resolve at load (800 ms) neither scores nor
  plays sounds. Replay playback (`replayAnimating`) records no stats.
- The score on screen is the **lifetime** score, saved in the goals stats. It is not a per-game score.
- The Collection collects every live match by its **shape family** (`core/families.js`): the free polyomino it makes,
  unfolded flat across the edges it crosses, or a corner family if it crosses all three. Orientations are read with up
  as up on the two walls and the floor as if folded down below the right wall, so the left/floor edge meets at a quarter
  turn. Collecting never touches the score or the RNG.

## Stack and commands

- Vanilla JS with ES modules, built with Vite. Public functions carry JSDoc types. There is no TypeScript for now.
- three.js is **pinned to an exact version** (0.187.0 since 2.10; r128 before). Upgrading it re-records the render frames
  (`UPDATE_GOLDEN=1 npx playwright test render-parity`) after `REFERENCE=original` shows the game still looks like 0.9.
  After a change of dependencies, restart any running `npm run dev` (Playwright reuses it) with `--force`, which
  re-bundles them: in 2.10 a dev server served the old three.js after the upgrade.
- Vitest runs the unit tests and Playwright runs the parity and smoke tests.

Commands (run `npx playwright install chromium` once per machine):
- `npm run dev`: Vite dev server. The game is at `/`; the original is at `/original/boxed-in.html`.
- `npm test`: Vitest, about 5 s. Covers the core/ unit tests and **headless parity**: every fixture replayed against `core/board.js`
  through `Board.settle()` and through the real turn flow (board, RNG state, combo level, score, and final shapes and stats).
- `npm run test:e2e`: Playwright: the smoke test plus parity against the golden fixtures (about 8 min).
  For a quick run use `npx playwright test --grep "s1000-c6|smoke"`. Parity tests `/index.html` by default;
  `PARITY_TARGET=/original/boxed-in.html` checks whether the original still plays the fixtures. `smoke-game.spec.js` runs
  a boot test and a UI tour (every panel, toggle and replay control) on both pages, and fails on any page error.
  `render-parity.spec.js` requires the game to draw exactly the frames it was recorded drawing (deterministic frames, seeded
  `Math.random`; a hash per frame in `tests/fixtures/golden/render-*.json`, the frames written to `test-results/` on a mismatch).
  With `REFERENCE=original` it requires the game's frames to look like the original's, within the difference of three's
  shadow filters (2.10); the original is served with 2.5's refill fix (`patchOriginal` in `tests/e2e/driver.js`) so both deal the same board.
  `saved-data.spec.js` requires the game to load data saved by the original the way the original does, apart from
  the Collection, which since 2.4 it compares with a recording of the game (`saved-data.json`).
  `ui-parity.spec.js` (about 1 min) plays a tour with real mouse, touch and keyboard input (cube clicks, every panel and toggle,
  the debug bar, replay keys) and requires the DOM, localStorage, game state, popups, toasts and sound notes of the recording.
  `replay-parity.spec.js` (about 40 s) exports a replay, checks that `replay-0.9.json` is refused, imports the export with a real
  file chooser, and drives the whole replay bar over it, comparing every step and export with the recording.
  `backlog-fixes.spec.js` (game only) checks the 2.3 fixes that only show in the page, and `collection.spec.js` (game
  only) the 2.4 Collection: lazy cards, its controls, a 0.9 save's families, saving on pagehide, reset.
  `how-to-play.spec.js` (game only) checks the 2.6 how-to-play screen with real mouse, touch and keys: it opens on a first
  visit and for a 0.9 save, keeps clicks off the board, closes every way without a click reaching the board, and follows
  the rules in play. The screen opens at load until `howToPlaySeen` is set, so every other test that writes
  `boxedIn_settings` sets it (`HELP_SEEN` in `tests/e2e/driver.js`; `prepareGame` does it).
  `levels.spec.js` (game only) checks the 2.8 levels: a 0.9 save's level, a level-up on the HUD and its toast, the
  Level & Rewards panel (locked and unlocked rewards, choices kept over a reload), and Reset Progress locking them again.
  `settings.spec.js` (game only) checks the 2.9 Settings cleanup: the Effects row only opens the Effects panel, a 0.9
  save's unused `flairEnabled` is dropped, and a color count change keeps the lifetime score, level and records.
  `records.spec.js` (game only) checks the 2.7 personal records: the celebration card and fanfare, Text Popups off,
  the records in the Collection's stats, and a 0.9 save's records.
  `accessibility.spec.js` (game only) checks 2.11: Reduce Motion (Auto follows `page.emulateMedia({ reducedMotion })`,
  also mid-game; On and Off saved) holding Spinning Cubes and Particles off, play with no particles, still stars and
  popups that only fade (every `Element.animate` call recorded), the toast's CSS, and the Colorblind-safe palette.
  `tablet.spec.js` (game only) checks 2.12 on emulated tablets (Safari's page size, portrait and landscape) and a phone:
  every reachable control at least 44 px on touch (0.9's sizes with a mouse), Settings without scrolling, fixture moves
  made by taps alone (across edges, after turning), drags, touch scrolling, the record card off the board, the replay bar.
  Its drag and scroll tests use Chromium's touch protocol (CDP).
  `panels.spec.js` (game only) checks 2.14: Escape closes the panel on top, one per press (each panel over Settings, the
  reset dialog over the Collection, a panel open in replay before replay itself), and a panel's list fades at the bottom
  while there is more below (Settings in a laptop-sized window, the Collection as it renders cards, How to Play).
  `stuck-board.spec.js` (game only) checks 2.15: a move that leaves the board stuck shows its notice, cutting in ahead
  of a toast on screen, before the cubes reshuffle, and play goes on as recorded; a stuck deal starts reshuffled.
  The two tours, the render frames and saved-data's Collection compare with `tests/fixtures/golden/<name>.json` (`tests/e2e/golden.js`). `REFERENCE=original` plays the
  same tour on the original instead, and `UPDATE_GOLDEN=1` re-records from the game.
- `npm run fixtures:capture`: re-capture `tests/fixtures/golden/seed-*.json` from the game (about 3 min), only for a deliberate
  gameplay change. `-- --check` re-captures and compares instead of writing; `-- --target original` captures from the original.
- `npm run build`: production bundle in `dist/`, for the base path `/boxed-in/`. `npm run preview` serves it there.
- Deploy: `.github/workflows/ci.yml` builds and unit-tests every PR. Once a day (10:00 UTC) it publishes `main` to
  https://lardratboy.github.io/boxed-in/, only if `main` has changed since the last successful deploy and its tests pass.
  A merge is therefore live by the next day. To publish sooner: `gh workflow run ci.yml` (same check), or add
  `-f force=true` to deploy regardless. A PR's CI run must be green before it is merged.
- `open original/boxed-in.html`: run the prototype without a server (it loads three.js from a CDN)

## Conventions

- Keep modules small (about 300 lines at most) and use named exports. Add no new globals. The only exception is a dev-only
  `window.__boxedIn` hook that Playwright uses (`src/dev/test-hook.js`). Its contract is documented at the top of `tests/e2e/driver.js`.
- Constants such as grid size, spacing, timings and score values live in `src/config.js`. Logic contains no magic numbers.
- Text inserted into the DOM from data goes through `textContent`, or is escaped first.
- When you extract a self-contained function from the original, add a differential unit test: load the original's
  version with `loadOriginalFunction()` (`tests/unit/original-source.js`) and compare the two over every input you can enumerate.
  `tests/unit/adjacency.test.js` is the model. Then add tests that state the rules in plain terms.
