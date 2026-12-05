# Roadmap

Work top to bottom. Each step gets its own branch and PR. Tick a step's box in the PR that completes it.
The rules for each phase are in `CLAUDE.md`.

## Phase 1: Refactor into modules (behavior parity). Done: `v0.9.0-modular`

The approach replaces the original piece by piece. First the original script moves into `src/legacy.js`.
Modules are then extracted from it one at a time, and the parity test stays green after every step
until `legacy.js` is gone.

- [x] **1.0 Scaffold.** Add `package.json`, Vite, Vitest, Playwright and `three@0.128.0`, plus the npm scripts
      listed in CLAUDE.md. `npm run dev` should serve the original game unchanged.
- [x] **1.1 Golden fixtures from the original.** A Playwright script loads `original/boxed-in.html` with
      `Date.now` stubbed to a fixed seed, sets `hasUserInteracted = true` and a near-zero `gameSpeed`, and
      runs a scripted list of moves through `trySwap`, waiting for `isProcessing` to clear after each one. After every move it records
      `snapshotBoard()`, `score` and `gameRng.getState()`. Cover at least 3 seeds, crossed with the settings
      colors 5/6/8, match 3/4/5 and swap modes. Write the results to `tests/fixtures/`. (The original's top-level
      `let` and `function` names can be reached from `page.evaluate`.)
- [x] **1.2 Lift into a module.** Move the markup to `index.html`, the CSS to `src/styles/` and the script to
      `src/legacy.js`, importing three from npm. Add the dev `window.__boxedIn` hook, using the contract in `tests/e2e/driver.js`. Parity passes with
      `PARITY_TARGET=/index.html`, and the
      game plays the same way.
- [x] **1.3 `config.js`, `core/rng.js` and `core/adjacency.js`**, with unit tests that cover every cross-face edge in
      each swap mode.
- [x] **1.4 `core/shapes.js`**: the shape catalog and `classifyShape`, with a test for every shape in all four rotations,
      plus bridge, trifecta and blob.
- [x] **1.5 `core/cube.js`, `core/board.js` and `core/matching.js`.** Fixture parity now runs headless in Node, with no
      browser involved.
- [x] **1.6 `persistence/`**: storage, settings, colors and progress, using the same keys and data shapes. Add a test that
      data saved by the original loads correctly.
- [x] **1.7 `game/`**: the event emitter, game state, the turn flow and `core/scoring.js`. The turn flow emits events
      and no longer calls the DOM or sound directly.
- [x] **1.8 `audio/`**: the sound manager and sound definitions, driven by events.
- [x] **1.9 `render/`**: scene, lights, camera fit, cube renderer, particles, starfield and per-frame cube animation.
- [x] **1.10 `ui/`**: HUD, bonus popups, toast, input and raycasting, keyboard, debug bar and every panel.
- [x] **1.11 Replay**: `game/replay.js` and `ui/replay-bar.js`. An exported replay from the original must still import.
- [x] **1.12 Remove `legacy.js`.** After this, `main.js` only wires modules together. Pass full parity, run the playtest checklist below, and tag
      `v0.9.0-modular`.

### Playtest checklist (use it at 1.2, 1.10 and 1.12, and for any UI change)

- [ ] Select, deselect, swap on one face, swap across an edge (each pair of faces), and an invalid swap (it plays a buzz)
- [ ] The combo HUD throbs, the blocks counter shows +N popups, and the chain score flash appears
- [ ] Each bonus fires at least once: Smart Move, Line Clear, Triple Threat, Boxed In
- [ ] A new shape triggers its toast, and the Collection panel lists it (try all 3 sort orders)
- [ ] Every Settings toggle survives a reload. Changing the color count resets the board
- [ ] Colors panel: edit, apply and reset. Effects panel: every toggle and reset. Sounds panel: preview, toggle, all on and all off
- [ ] Replay: `R`, arrow keys, Home/End, Space for auto-play, speed, slider, Play From Here, export, import, exit
- [ ] Debug bar (`D`), window resize, and touch input on a phone

## Phase 2: Make it a finished game. Done: `v1.0.0`

The goal is a casual, friendly game of endless play, hosted on GitHub Pages, for desktop and tablet. Gameplay can now change,
but each step changes only what it is about (rules in `CLAUDE.md`).

Decisions (planned with the user on 2026-12-02):
- **Session:** endless play. There is no game over, move limit or timer.
- **Score:** no per-game score or high-score table, because an endless game has no end to score. Instead:
  - **Personal records** for single moves: most points, longest chain, most cubes cleared. Beating one is celebrated.
  - **Levels** on the lifetime score: a level and a progress bar on the HUD, with cosmetic unlocks along the way.
- **Collection:** open-ended. Every matched group is collected by its shape family, so there is always another shape to find
  (added the same day, after looking at `original/shapecollector.html`).
- **Onboarding:** a how-to-play screen.
- **Platform:** desktop and tablet first, with mouse and touch on large screens. Phones should work but are not the target.
  Hosting is GitHub Pages.

- [x] **2.1 Re-baseline the tests.** Until now the tests compared the game with the frozen original. From here on, the game changes
      on purpose, so:
      - Make `fixtures:capture` capture from `/index.html`.
      - Make the golden fixtures the record of the game as of `v0.9.0-modular`.
      - Decide what happens to the live side-by-side tests (render, UI and replay parity) once a step changes what they compare:
        retire them, or point them at fixtures captured from our own game.

      A step that changes gameplay on purpose re-captures the fixtures in its own PR and explains the change in the decision log.
- [x] **2.2 Deploy to GitHub Pages.**
      - GitHub Actions runs the build and unit tests on every PR, and deploys `main` to Pages (set Vite's `base` for the repo path).
      - The counter.dev analytics loads only in the deployed build (Backlog).
      - Decide whether the original prototype is published too.
      - Done when the game plays at the Pages URL on a desktop browser and on a tablet.
- [x] **2.3 Fix the Backlog bugs that do not change gameplay.** For replay:
      - stepping past the last move
      - the ⏸ button left showing
      - a pending animated step that survives leaving replay
      - Import and Export only reachable in replay mode

      Also: fragile saved colors, particles that keep the old colors, the panels' `innerHTML` templates (`createElement` and
      `textContent` instead), sound previews cut short while sound is off, and changing the color count mid-chain. Each fix gets a
      test. Remove the tests that pinned the old behavior.
- [x] **2.4 Collect every shape.** Every matched group is collected by its **shape family**, so the Collection never runs out.
      The model is `original/shapecollector.html`, a flat 8×8 prototype that is frozen like the 0.9 original.
      We take its collection and leave the rest of that prototype (tap to clear, energy, power-ups, game over).
      - **Family.** Take the group's cells and put them in canonical form: the lexically smallest signature among the 8 rotations
        and reflections (`getCanonicalSignature` in the prototype). This means an S and a Z are one family. This is pure code in
        `core/`. Unit-test it on every free polyomino up to 7 cells.
      - **Three walls, not one plane.** If a group crosses one or two of the edges where walls meet, unfold it flat across those
        edges: cut along an edge it does not cross. An L folded over an edge is then the same family as a flat L.

        A group that crosses all three edges wraps the corner and cannot lie flat. Make it a **corner family**, keyed in
        corner coordinates up to the corner's 6 symmetries (the permutations of x, y and z). Corner families exist only in Boxed In.
      - **What each family records.** Like the prototype, use bit fields:
        - how many times it was found, and its discovery order
        - the colors it was found in
        - its orientations
        - where it was found: on each wall, or folded over an edge

        These give completions to celebrate: every color in play (the prototype's "Rainbow"), all 8 orientations, and every wall.
        Decide which completions to keep, and which frame the orientations use on each wall.
      - **Saved data.** Use a new key, `boxedIn_families`, compact like the prototype's `{sig: {n, b, d}}`. Save it with a short
        debounce and on `pagehide`. The reset dialog clears it. `boxedIn_goals` keeps loading unchanged.
      - **The 17 named Collection entries.** Decide what they become. Proposal:
        - Bridge, Trifecta and Panel Clear stay as awards.
        - The named shapes become names on their families, using the tetromino and pentomino letters.
        - Fix here the two Backlog bugs about classifying shapes, which move here from 2.5: u-shape and U-shape can never be
          discovered, and matches that fit no pattern are missing from the stats.
      - **Collection panel.** One card per family: the shape drawn, color pips, orientation pips, walls and the count.
        - Sort by most found, by discovery or by completion, and filter by size.
        - Show "this session" beside "all time".
        - Build the cards with `el()`, and render them lazily, because there can be thousands of families.
      - **Toasts.** New families come often early on, so decide which discoveries get a toast. For example: every new family up to
        N cells, and a counter for the rest.
      - **Score and RNG.** Neither changes: collecting only tracks progress. Fixtures change only because the stats now count every
        match. Re-capture them and say why in the decision log. Whether Levels (2.8) count Collection progress is decided there.
- [x] **2.5 Fix the Backlog bugs that change gameplay:**
      - the smart refill that mostly does nothing
      - the inconsistent scoring before the first click

      The refill fix changes the RNG stream, so the replay format gains a version field. (Planned: replays from 0.9 still import.
      Changed at the user's request: nobody relies on old replay files, so the game refuses them; see the decision log.)
- [x] **2.6 How-to-play screen.**
      - Shown on the first visit, and from the menu after that.
      - Covers selecting and swapping (including across the edges where walls meet), matching N or more, chains, the bonuses, and
        the Collection.
      - Works with mouse and touch, and stays out of the way of play.
- [x] **2.7 Personal records.**
      - Track the best single move by points, the longest chain (the existing `maxCombo`) and the most cubes cleared in one move.
      - New fields in `boxedIn_goals` stats get defaults, so saves from 0.9 load unchanged.
      - Beating a record shows a celebration popup and sound, with the existing combo-record teaser as the model.
      - The records are listed in the Collection panel's stats.
- [x] **2.8 Levels.**
      - The lifetime score sets a level, shown on the HUD with a progress bar toward the next one. Thresholds live in `config.js`.
      - Levels unlock cosmetic rewards, such as color themes, cube styles and starfields. Define the list in this step.
      - Players with progress from 0.9 start at the level their lifetime score has already earned.
      - Rewards are cosmetic only and never change the rules.
- [x] **2.9 Clean up Settings.** Fix the "Effects" row that only toggles spinning cubes, and remove the `flairEnabled` setting that
      is saved but never used. Changing the color count keeps the lifetime score by design, now that the score drives levels.
- [x] **2.10 Upgrade three.js** from r128 to the current release. Re-capture the render test frames, and check visually that the
      game still looks the same.
- [x] **2.11 Accessibility.** Respect `prefers-reduced-motion` (spin, popups, particles, screen flash). Add a colorblind-safe
      palette option; the letter and number symbols are already in place.
- [x] **2.12 Tablet polish.**
      - Touch targets and layout at tablet sizes, in portrait and landscape.
      - Selecting and swapping with touch only, and the panels on a touch screen.
      - Test on a real tablet. Touch on a phone is still unchecked from Phase 1; check it here too, as a secondary target.
- [x] **2.13 Release 1.0.** Run the playtest checklist on desktop and tablet, update the README, and tag `v1.0.0`.
      (The tag waits for 2.14, which the playtest led to.)
- [x] **2.14 Panel polish**, from 2.13's playtest, before the tag:
      - Escape closes whichever panel is on top, every panel and the reset dialog, one per press. In replay it closes an
        open panel first, and leaves replay when none is open.
      - A panel's list fades at the bottom while there is more to read below it (the user chose a fade over paging, and
        over two columns for Settings with a mouse).

      Then tag `v1.0.0` on 2.14's commit.
- [x] **2.15 Stuck boards** (asked by the user after the tag). A board where no legal swap makes a match leaves an endless
      game with nothing to find; with Match 5+ it happens often. When that happens, the game says so and reshuffles:
      - Detect it after every turn, under the swap mode in play, counting swaps across the edges where walls meet.
      - Reshuffle with the game RNG, keeping every cube and its color, into a board with no match and at least one move.
        A new game never starts stuck.
      - The reshuffle changes the RNG stream: bump the replay format and re-capture the fixtures.

Ideas for after 1.0:
- A daily challenge: the same seed for everyone and a fixed number of moves, with a score and the replay as proof. Seeded
  boards and replay files make it cheap. It would be a second mode beside endless play, not a replacement.
- A TypeScript migration, reconsidered when Phase 2 is done.

## Backlog (problems found along the way)

- Replays keep only the last 25 moves (`maxWindow`).
- The move log saved under `boxedin-replay` is never read back. It is write-only.
- An import that fails (not a replay, or another format version, such as a file from 0.9) only warns in the console: the
  player sees nothing happen. Show a toast instead (found in 2.5).
- `src/game/replay.js` is 392 lines, over the ~300 guideline (330 before 2.3, 375 before 2.5). Split the move log (`startLog`, `recordMove`,
  `recordSnapshot`, `exportData`) into its own module.
- `ui-parity`'s toast list can differ under load: a new family gets its own toast or joins "+N new shapes" depending on how
  many toasts still wait (`COLLECTION.toastMaxWaiting`), and toasts run on real timers. It failed once in 2.6's full e2e run
  (102 of 103 passed) and passed alone. Drive the toast queue from the test's clock, or compare toasts as a set of finds.
- `collection.spec`'s big-collection test ("renders a page of cards at a time") can fail under load: it found 96 of 531
  cards. In 2.9's full e2e run it and the pagehide test failed and passed alone; run 6 times at 6 workers, the big-collection
  test failed 2 of 6 on `main` too. Wait for the lazy render rather than counting at once (found in 2.9).
- `render-parity`'s init script appends its HUD-hiding style to `document.documentElement`, which is still null when init
  scripts run, so it throws (a page error) and the style never applies. Harmless, since only the WebGL canvas is captured,
  but the style and the error should go (found in 2.10).
- On a phone in landscape (844×390) the HUD (title, score, level) covers the top of the board, and a toast its bottom: the
  camera fit leaves 12% of the height for the HUD (`fitCameraToBoard`), less than the HUD takes on a short screen. Fitting
  to the HUD's real height would change the render frames. Phones are a secondary target (found in 2.12). The same shows on a tablet in
  landscape: on an iPad mini (Safari's 1024×694) the top corner cube covers the middle of the level bar (the bar ends at
  y 139, that cube's center is at 158), and a toast covers the floor's front cubes for its few seconds (taps go through
  it). An iPad Pro 11 in landscape (1194×764) and desktop windows show a smaller overlap (found in 2.13).
- On a touch screen a tapped button keeps its `:hover` style until the next tap elsewhere (iPad Safari does this), so a
  Settings toggle keeps a white border after a tap. Put the 28 `:hover` rules under `@media (hover: hover)` (found in 2.12).
- The controls line under the board ends "Please leave feedback" (0.9's text) with nowhere to leave it. Link it to the
  repository's issues, as the README does, or drop it (found in 2.13).
- A replay plays its moves under the rules in play now, not those of the game it records: after a change of Match Size
  (since 0.9) or Swap Mode (since 2.15, which decides when a board is stuck) mid-game, an animated step of an earlier
  move can play out differently from its log. Stepping and jumping show the logged boards, so only the animation
  differs. Replaying under the log's own settings would fix it (found in 2.15).
- `replay-parity` fails in full e2e runs at 6 workers and passes alone: it reads a replay step while the step still animates
  (cells still empty, the label one move behind). Once in 2.11; in all three of 2.12's full runs (135 tests). Wait for the
  step to finish rather than for a fixed time (found in 2.12).

## Decision log

- 2026-12-02: `original/` is frozen and serves as the reference for parity.
- 2026-12-02: The stack is vanilla JS, Vite, Vitest and Playwright, with three pinned to 0.128.0 for Phase 1. This is the
  smallest jump from the prototype. TypeScript and the three upgrade will be reconsidered in Phase 2.
- 2026-12-02: The refactor replaces the original piece by piece through `src/legacy.js`, with parity fixtures captured from the original
  before any code moves.
- 2026-12-02 (1.0): Until step 1.2, `npm run dev` and `npm run build` use `original/boxed-in.html` as their entry.
  The build minifies the original's inline CSS and leaves its script untouched; a check against `vite preview` found no errors.
- 2026-12-02 (1.0): Playwright tests block `cdn.counter.dev` (`tests/e2e/helpers.js`) so test runs don't count as visits.
  Until 1.2 the e2e tests need network access, because the original loads three.js and its fonts from CDNs.
- 2026-12-02 (1.0): Vitest uses `passWithNoTests` so `npm test` succeeds before unit tests exist. Remove it once 1.3 adds them.
- 2026-12-02 (1.1): Fixtures cover 3 seeds × 27 settings combinations (colors 5/6/8, match 3/4/5, swap neumann/moore/free),
  with 40 moves each: 3,240 moves in total, about 2,200 of which make a match. They are stored as 3 files of about 300 KB, one per seed.
  Moves come from a mulberry32 chooser with its own seed, so the game's RNG is untouched; 80% of moves are picked to make a match when one exists.
  The fixtures record the board, score, RNG state and combo level after each move, plus the final shape counts and stats.
- 2026-12-02 (1.1): Parity runs at `gameSpeed = 0`. Every gameplay timer then fires in the order it was scheduled, which in
  this code is the same as the order of their delays, so results match normal speed. The game logic never reads frame timing.
- 2026-12-02 (1.1): Tests serve three.js from `node_modules` (byte-identical to the CDN r128 file) and block fonts and
  analytics, so parity runs offline. Fonts only change the letters drawn on cube textures.
- 2026-12-02 (1.1): The fixtures never contain a u-shape, a U-shape or a panel clear (1.4 found the u-shapes are unreachable; see Backlog). Step 1.4 covers the shapes with unit tests;
  the panel-clear bonus needs a unit test in 1.7.
- 2026-12-02 (1.1): The capture is deterministic: `--check` reproduced all three files byte for byte. Seed 4242424242 with 8 colors
  settles to the same starting board under match-4 and match-5, so there are 26 distinct starting boards rather than 27. This is expected.
- 2026-12-02 (1.2): `src/legacy.js` is byte-identical to the original's script (lines 1285–4017) apart from the
  `import * as THREE` at the top and the hook at the bottom. The hook is behind `import.meta.env.DEV`, so production
  builds don't include it. A scan for assignments to undeclared variables, which strict mode would reject, found none,
  and the UI tour runs every handler without errors.
- 2026-12-02 (1.2): The CSS is split into 12 files in `src/styles/`, imported by `index.css` in the original order. The only
  rule that moved is the original's last rule, `#goal-toast .toast-text strong`, which went to `toast.css`; no other
  rule targets that element. The markup in `index.html` is identical to the original's. The counter.dev script stays for now (see Backlog).
- 2026-12-02 (1.2): three.js is now bundled (565 kB minified, 142 kB gzipped) instead of loaded from a CDN, so
  `chunkSizeWarningLimit` is 700 kB.
- 2026-12-02 (1.2): `smoke-game.spec.js` replaced `smoke-original.spec.js`. It runs the same boot test and a full UI tour against
  both pages. Screenshots of the original and the new page with the same seed are identical apart from the starfield
  (`Math.random`).
- 2026-12-02 (1.3): `config.js` holds board geometry, the speed map, the smart-refill odds, bonus scores and the turn-flow
  timings. Animation and UI durations (popups, combo throb, bonus text, camera border) stay in place and move with
  their modules in 1.9 and 1.10. `legacy.js` keeps local `gridSize/spacing/offset` aliases until the board moves in 1.5.
  Bonus texts are now template strings built from `SCORE`; they render the same text.
- 2026-12-02 (1.3): The functions in `core/rng.js` and `core/adjacency.js` are the original functions, moved verbatim. The only
  changes are that `shuffle` takes its `random` function as a parameter, and there is a new `canSwap(mode, a, b)` that
  replaces the inline ternary in `trySwap`. Unit tests compare them with the original's own source over every pair of the
  75 cells and over 2,000-draw RNG streams, and spell out every edge where walls meet in each swap mode. Three planted bugs were
  each caught. `passWithNoTests` is removed.
- 2026-12-02 (1.3): Parity runs at `gameSpeed = 0`, so it cannot detect a wrong value in `TIMING`. Each timing replacement
  was made by exact-text substitution with a check that it matched once, keeping the same numbers.
- 2026-12-02 (1.4): `core/shapes.js` holds `SHAPES` (the catalog), `PATTERNS` and `classifyShape` with its helpers, moved
  verbatim from `GoalsManager`. The class now uses `this.shapes = SHAPES` and the imported `classifyShape`. Pattern order
  is significant (the first match wins) and is documented. Unit tests compare the module with the original's
  `GoalsManager.classifyShape` for all 1,067 polyominoes of up to 7 cells, at every position on every face, and for random
  groups spread over two or three faces. `loadOriginalClass()` and `memoryStorage()` were added to `tests/unit/original-source.js`.
- 2026-12-02 (1.5): `core/board.js` is a `Board` class that owns the cubes, the row indexes and the RNG. Its methods are the original
  board functions, moved verbatim, with the globals mapped to board state; they were generated by script and reviewed. The board
  reads `colorKeys` and `minMatchSize` through a `rules` object, which in `legacy.js` is a pair of getters, so the Settings toggles
  still take effect immediately. `legacy.js` now calls `board.*`, and `gameRng` became `board.rng`. `settle()` now returns
  the number of rounds; the original returned nothing.
- 2026-12-02 (1.5): `core/matching.js` contains the original `findMatches`, `detectLineClears`, `wouldCreateMatch` and `pickSmartColor`,
  with their globals made into parameters. `core/cube.js` replaces `THREE.Vector3` with a small `Vec3` that does the same arithmetic
  (`clone`, `copy`, `lerp`, `distanceTo`), so `core/` has no three.js import. A test checks it against `THREE.Vector3`.
- 2026-12-02 (1.5): **Headless parity**: `tests/unit/parity.test.js` replays all 81 fixtures against `Board` in Node in under 1 s.
  Each move is `swap` and then `settle`, which is what the turn flow does to the board. It checks the board, RNG state and combo level.
  Score and stats are added when the turn flow moves in 1.7. The board encoding helpers moved to `tests/fixtures/fixtures.js`.
- 2026-12-02 (1.5): `COLOR_KEYS` moved to `config.js`, and `ColorManager` uses it.
- 2026-12-02 (1.5): The global rename `logicalCubes` → `board.cubes` also renamed the parameter of `InstancedCubeRenderer.render(logicalCubes)`.
  The unit tests passed, but the build failed. The parameter was restored, and that method is again identical to the original.
  CLAUDE.md now says to run the build before the tests.
- 2026-12-02 (1.6): `persistence/` contains `storage.js` (the four keys), `settings.js` (`SettingsManager`), `colors.js` (`ColorManager`,
  `DEFAULT_COLOR_MAP`) and `progress.js` (`Progress`, the data half of `GoalsManager`). All were moved verbatim. Each class takes a
  storage object, defaulting to `localStorage`. `Progress` calls an `onDiscover(key)` hook where the original called
  `queueToast`. In `legacy.js`, `GoalsManager extends Progress` and adds the toast and the Collection panel; those move to `ui/` in 1.10.
- 2026-12-02 (1.6): Compatibility with saved data is checked in two places:
  - `tests/unit/persistence.test.js` runs the original classes and ours on the same storage: loading full, older, partial
    and corrupt saves; saving in both directions; and 400 random progress events with identical saved JSON after each.
  - `tests/e2e/saved-data.spec.js` plays the original until it has saved real data, then loads that data into both pages and
    compares the score, settings, Collection, stats, colors, effects and sounds. Pointing the game at a different settings key
    makes it fail.
- 2026-12-02 (1.7): The turn flow is split into these modules:
  - `game/events.js`: an `Emitter` and 8 `EVENTS` with documented payloads.
  - `game/game-state.js`: `GameState` holds the score, combo, selection, `isProcessing`, `hasUserInteracted`, `replayAnimating` and `gameSpeed`.
  - `game/turn.js`: `Turn` contains `trySwap` and `processMatches`, moved from the original, plus `resolveAtLoad`.
  - `core/scoring.js`: the chain score and the bonus rules.
  - `persistence/track-progress.js`: records stats from events.

  `Turn` schedules its timers through an injectable `schedule` (setTimeout by default), so tests can drive them with a manual clock.
  The DOM and sound code that was inline in the turn flow is now event listeners in `legacy.js`, unchanged in substance.
  Those listeners move to `audio/` and `ui/` in 1.8 and 1.10.
- 2026-12-02 (1.7): `gameSpeed` and `replayAnimating` moved into `GameState`, because the turn flow reads them and replay changes them.
  The legacy globals were renamed to `state.*` / `turn.*` by script, skipping comments. A grep afterwards found one bad hit,
  the CSS class `'chain-score-flash'`, which is fixed. The new names `state`, `events` and `turn` shadow nothing in `legacy.js`.
- 2026-12-02 (1.7): **Listener order matters once.** The combo HUD's `CHAIN_END` listener reads the previous best combo, so it must
  subscribe before `trackProgress`, which raises the best combo. Both files note this. Other effects now run in a slightly different
  order within the same synchronous step, for example `recordMatch` runs after all groups are highlighted instead of being interleaved
  with the highlighting. None of these changes is observable, because `classifyShape` ignores `matchPhase`.
- 2026-12-02 (1.7): Evidence of parity:
  - Headless parity now also replays all 81 fixtures through the real `Turn` and progress tracking. It checks the score after every move
    and the final shapes and stats, in under 2 s.
  - `tests/unit/turn.test.js` loads the original's own `trySwap`, `processMatches`, `selectCubeLogic` and `saveLifetimeScore` into a
    shared scope (the new `loadOriginalFunctions`). It runs them in lockstep with `Turn`, timer by timer, and compares state, every cube,
    sounds, popups, replay calls and progress. It covers 15 random games of 30 moves at 4 game speeds, with clicks, replay and
    preselection varied, plus crafted Boxed In and Panel Clear boards. The crafted boards are the panel-clear test that 1.1 asked for.
  - A one-off browser check played 20 fixture moves on both pages with sound on. The oscillator notes, the popups and the HUD text
    matched on every move. At gameSpeed 0, one run had one note land in the next move's window: toast jingles run on unscaled timers.
    A rerun matched on every move, and so did a run of the original against itself.
- 2026-12-02 (1.7): `SELECTED_SCALE` (1.15) moved to `config.js`.
- 2026-12-02 (1.8): `audio/` is split into three files:
  - `sound-defs.js`: `SOUND_DEFS` holds each sound's key, settings key, label, recipe and preview arguments. The recipes are the original
    `_click`…`_goalDiscovered` methods, moved verbatim with `this` as a parameter.
  - `sound-manager.js`: `RetroSoundManager` is the synth. It is verbatim apart from `play(name, …args)`, which replaces the ten
    `_name` methods, and `loadSettings(get)`, which replaces the init code in `legacy.js`. `AudioContext` and `setTimeout` are
    injectable for tests.
  - `game-sounds.js`: `connectSounds(events, sound)` plays the turn sounds from events, so the turn listeners in `legacy.js` no longer
    call sound. UI clicks, panel previews and the toast jingle still call the synth directly; those calls move with `ui/` in 1.10.
- 2026-12-02 (1.8): `connectSounds` must subscribe before `trackProgress`. A shape discovered in a round plays its jingle from the progress
  listener, and the original played the match sound first. Both files note this.
- 2026-12-02 (1.9): `render/` is split into five modules. Each is the original code moved verbatim, with its globals passed in:
  - `scene.js`: `createStage` (scene, camera, renderer, lights), `getBoardBounds` and `fitCameraToBoard(camera, w, h)`.
  - `cube-renderer.js`: `InstancedCubeRenderer` and `createColorTexture`. The colors in play, the color lookup, effects and the clock are injected.
  - `particles.js`: `ParticlePool`, plus `connectParticles` for `CUBE_POP` events.
  - `starfield.js`: the starfield generator and `rotateStarfield`.
  - `cube-animation.js`: `CubeAnimator`, the per-frame cube loop from `animate()`.

  `Math.random` (cosmetic only) is injectable for tests. `COLOR_LETTERS` and `COLOR_NUMBERS` moved to `config.js`. `animate()` in
  `legacy.js` now only calls the modules.
- 2026-12-02 (1.9): `settingsManager` and `flairSettings` are now created before the three.js stage, because the particle pool and cube
  renderer keep a reference to `flairSettings` and read it live. Both are plain data read from localStorage. The three.js objects are
  created in the original order, so the scene's children keep their order.
- 2026-12-02 (1.9): Evidence of parity:
  - `tests/unit/render.test.js` runs each module against the original's code on real three.js r128 in Node: textures by their canvas
    call log, the starfield geometry, 400 frames of particles, 200 frames of instance matrices, flash, cursor and raycast lookup, the
    camera fit at 9 screen sizes, and 400 frames of `animate()` against `CubeAnimator`.
  - New permanent e2e test `tests/e2e/render-parity.spec.js`: on both pages, Math.random is seeded, frames are stepped by the test, and
    the WebGL buffer is read in the task that drew it. It requires identical pixels in 17 frames per variant, covering mid-slide refills,
    particles, the selection cursor and two window resizes. The original reproduces its own frames exactly under this harness. A planted
    cursor-scale bug made it fail.
- 2026-12-02 (1.8): Evidence of parity:
  - `tests/unit/sound.test.js` runs the original `RetroSoundManager` class and ours on a fake `AudioContext`, which logs every node, parameter
    call and time. It compares every public call and every preview, with the context running or suspended, the master switch on or off,
    and toggles on or off. It also covers a 500-plus-event overlapping sequence and the no-Web-Audio fallback.
  - The turn differential test now uses the real `connectSounds`.
  - In the browser, the 20-move sound and popup check matched the original on every move at speeds 1 and 0. Every Sounds panel preview,
    with sound on and with sound off, played the same notes as the original, and the labels, the toggle and the saved setting matched too.
- 2026-12-02 (1.10): `ui/` holds the DOM side of the game, each piece moved verbatim with its globals passed in:
  - `hud.js`: score, blocks counter, combo display and chain score flash (`Hud`), driven by turn events through `connectHud`.
  - `bonus.js`: the bonus popups and their slots (`BonusPopups`, `connectBonuses`). `toast.js`: the new-shape toast queue.
  - `input.js`: `Picker` (raycast from screen to cube) and `connectInput` (click, right-click, tap).
    `keyboard.js`: `D` and the replay keys. `debug.js`: the debug bar.
  - `panels/`: settings, collection, colors, effects, sounds and the reset dialog. Each `setup…Panel(ctx)` takes one shared context
    (typed in `panels/context.js`). `dom.js` holds the overlay helpers they share.

  The HUD subscribes before progress tracking, as the original read the best combo before recording it.
- 2026-12-02 (1.10): The rule settings that were loose `let`s in the original (`colorCount`, `activeColorKeys`, `usingNumbers`,
  `swapMode`, `minMatchSize`) are now one `gameSettings` object. The Settings panel changes it and the board and turn read it live.
  The replay log still records `colorCount, minMatchSize, swapMode` in that order.
- 2026-12-02 (1.10): `GoalsManager` is gone. Stats and shapes stay in `persistence/progress.js`, the toast is `ShapeToast` (fed by
  `progress.onDiscover`), and the Collection panel is `ui/panels/collection.js`.
- 2026-12-02 (1.10): The panels keep the original's `innerHTML` templates, against the `textContent` convention, so their markup is
  identical to the original's. Moving them to `textContent` is a Phase 2 Backlog item.
- 2026-12-02 (1.10): The dev hook gains `cubeScreenPos(ref)`, the on-screen center of a cube, and `selected()`, the selected cube,
  on both pages, so tests can click cubes with real mouse and touch events and see what the click did.
- 2026-12-02 (1.10): Evidence of parity: a new permanent e2e test, `tests/e2e/ui-parity.spec.js`. It plays the original and the
  refactor through the same tour with real input:
  - six moves by mouse clicks on cubes, then replay from the menu and from the keys (`R`, arrows, Home, End, Escape)
  - select, deselect, a click off the board, an illegal swap, right-click and touch taps
  - the debug bar, every Settings toggle through all its values, and the Colors, Effects and Sounds panels
  - the Collection sorts and the reset dialog

  After each of the roughly 80 steps it requires the same HUD, buttons, overlays, panel contents, localStorage, board, RNG state,
  score, combo, selection and popups. Over the whole tour it requires the same toasts and sound notes.
  - Both pages run one after the other with a seeded `Math.random`. Two live games side by side raced each other for frames and
    recorded a match at different times.
  - `Date.now` is a clock that the test moves forward one second per step, because the game seeds itself from it.
  - Planted bugs were each caught at the step where they happen: Home jumping to the end, Reset leaving the old score on screen,
  the swap-mode cycle reversed, and right-click ignored.
- 2026-12-02 (1.11): The replay is split in three:
  - `game/replay.js` (`Replay`): the move log and replay mode, the original code moved verbatim. It owns its timers and plays moves
    through `Turn`, and emits `REPLAY_*` events (`game/events.js`) where the original wrote to the DOM.
  - `ui/replay-bar.js`: the bar, the move indicator, the export download and the import file picker. The HUD shows replayed scores
    through `connectReplayScore`.
  - `persistence/replay-log.js`: saves the log.

  The bar's buttons and the replay keys call the same `Replay` control methods. The original's keyboard versions lacked the bar's
  "in replay mode" check, but the keys only act in replay mode, so the behavior is the same. The move log keeps its key order
  (`seed, settings, moves, snapshots, scores, rngStates, maxWindow`), so exports are byte-identical to the original's.
- 2026-12-02 (1.11): Evidence of parity:
  - `tests/unit/replay.test.js` runs the original's replay functions and its turn flow, together with its actual replay-bar and keydown
    handlers sliced from the frozen HTML, all in one scope against stand-in documents. It compares them with `Replay`, `Turn`, the
    bar, the keyboard and the HUD's replay score. Four random 400-operation sessions cover:
    - live moves, every replay key and bar button, and the slider
    - imports of good and bad files, and exports
    - timers fired all at once or a few at a time

    After every operation and every timer it compares the replay state, the move log, the board, the RNG, the score, pulsing cubes,
    the bar's DOM, the saved log, console messages and errors. Each session must reach replay mode, an import, auto-play, a
    mid-animation state and a fork.
  - New e2e test `tests/e2e/replay-parity.spec.js`. After 30 moves both pages export byte-identical files with the same name. A file
    exported by the original imports into the refactor through the real file chooser. Stepping, jumping, the slider, speed, auto-play
    to the end, Play From Here and live moves from the fork all match the original, and the forked log exports identically.
  - Five planted bugs were all caught: the window trimmed to 24 moves, the fork keeping the RNG state, the slider not moving, a
    replayed score shown but not adopted, and an import that skips leaving the replay it replaces.
  - Both tests fix `Date.now`, which names the export file.
- 2026-12-02 (1.12): `src/legacy.js` is gone. `src/main.js` (about 140 lines) only creates the instances and wires them together.
  The last pieces of logic moved to modules:
  - `persistence/settings.js`: `loadEffects` and `loadGameSettings` build the live effects and rules objects.
  - `game/new-game.js`: `startNewGame`, the original `initBoard`.
  - `render/loop.js`: the frame loop. `render/scene.js`: `keepCameraFitted` (startup fit and resize).
  - `dev/test-hook.js`: the hook, installed only when `import.meta.env.DEV` is true. The production bundle has no `__boxedIn`.

  Construction and subscription order are the original's. The one dropped line is the original's unused `Date.now()` at load (the
  seed is taken again in `initBoard`), and `Date.now` has no side effects. In `main.js` the managers lost their old names:
  `soundManager` → `sound`, `goalsManager` → `progress`, `settingsManager` → `settings`, `colorManager` → `colors`,
  `flairSettings` → `effects`, `gameSettings` → `rules`.
- 2026-12-02 (1.12): `game/replay.js` is 330 lines, a little over the module size guideline. It is the original's replay code moved
  verbatim, and splitting it now would only move code that has just been proven equal. Reconsider when Phase 2 fixes its Backlog bugs.
- 2026-12-02 (2.0): Phase 2 planned with the user. The session is endless play with no game over. With no end to score, there is
  no per-game score or high-score table. Personal records for single moves and levels on the lifetime score take their place,
  with cosmetic unlocks. Onboarding is a how-to-play screen. The target is desktop and tablet on GitHub Pages. A daily
  challenge with a fixed number of moves is an idea for after 1.0.
- 2026-12-02 (2.0): The Backlog question of whether the on-screen score should be the lifetime score is settled: it is, by design,
  because levels are built on it. Changing the color count keeps it.
- 2026-12-02 (2.0): The Phase 1 rules in `CLAUDE.md` give way to Phase 2 rules. Gameplay may change, but only in the step that is
  about it. Saved data from 0.9 keeps loading. A change to the RNG stream bumps the replay format version. A deliberate gameplay
  change re-captures the fixtures in the same PR.
- 2026-12-02 (2.1): The tests now check the game against recordings of the game. Everything is in `tests/fixtures/golden/`:
  - **Fixtures.** `seed-*.json` (moved from `tests/fixtures/original/`) are captured from `/index.html` by default. The capture
    script picks moves through three new test-hook functions (`cubes`, `canSwap`, `wouldMatch`), the same on both pages, and serves
    them with its own Vite server. Proof: `fixtures:capture --check` reported "same" for all three files when captured from the
    original with the new picker and when captured from the game. The only change to the files is their `source` line.
  - **Tour recordings.** `ui-parity` and `replay-parity` compare with `ui-tour.json` and `replay-tour.json`, recorded from the game
    (`tests/e2e/golden.js`). `REFERENCE=original` still plays the tours on the original. Both modes pass, so the recordings, the
    game and the original agree. To keep the files small and their diffs readable, big repeated values are stored once and
    per-step element states are stored as changes (315 KB and 141 KB).
  - **`replay-0.9.json`** is a replay exported by the original. It is the file `replay-parity` imports, and it never changes, so
    "replays from 0.9 still import" is checked from now on.
- 2026-12-02 (2.1): The side-by-side tests that still compare with the original live (`render-parity`, `saved-data`) are converted
  to recordings by the step that changes what they compare: pixels in 2.10 or 2.11, saved stats in 2.7 (numbers as
  renumbered when 2.4 was added). They are not converted now.
  Pixel recordings depend on the machine (fonts, GPU), while comparing with the original live does not. CI (2.2) runs the build and
  unit tests only. The e2e suite stays a local check. `smoke-game` keeps running on both pages.
- 2026-12-02 (2.2): The game is published on GitHub Pages at https://lardratboy.github.io/boxed-in/. The user's choices:
  - **Make the repo public.** Pages from a private repo needs a paid plan. Before making it public, the full history (17 commits)
    was scanned: no secrets or keys, and every commit uses the GitHub noreply address.
  - **Publish the game only.** The prototype stays in the repo for reference and tests, and Vite's build leaves it out.
- 2026-12-02 (2.2): `.github/workflows/ci.yml` builds and unit-tests every PR and every push to `main`, then deploys `main` to Pages
  if the tests pass. The e2e suite stays local (see 2.1).
  - Builds use the base path `/boxed-in/`, and so does `npm run preview`, which serves the build as Pages will. The dev server
    and every test stay at `/`.
  - The counter.dev analytics is no longer in `index.html`. A Vite plugin adds it only to builds made with `ANALYTICS=1`, which
    only the deploy job sets, so local development, tests and local builds are not counted.
  - Checked before merge with `vite preview` on a desktop and an emulated iPad (Pro 11) viewport: the build boots under
    `/boxed-in/` and takes clicks and taps, with no page errors, no failed requests and no test hook.
- 2026-12-02 (2.2): The first push to `main` failed CI, so nothing deployed. Two heavy differential unit tests (`wouldCreateMatch`
  on 100 boards, replay session seed 11) ran past Vitest's 5 s default on the GitHub runner (5.6 to 9.4 s; about 4.6 s locally).
  The PR's own run had passed just under the limit, and a rerun failed again. The unit-test timeout is now 30 s
  (`vite.config.js`), for the whole suite rather than per test, so the next heavy test doesn't hit the same limit.
- 2026-12-02 (2.3): Nine Backlog bugs fixed without changing gameplay. The golden fixtures are unchanged (`fixtures:capture -- --check`).
  - **Stopping a turn.** `Turn.cancel()` makes every pending timer of the turn do nothing and ends a chain under way with a new
    event, `CHAIN_CANCEL` (no `CHAIN_END`, no chain score; bonuses already scored stay, and progress saves them). It is used
    only where the board is about to be replaced: a new game, and replay stopping an animated move.
  - **Replay.** Jumping (Home, End, the slider, stepping back), Exit and Play From Here during an animated move now stop that move
    first: its pending swap never runs and its chain is cancelled. So the move can't land on another board, and the index can't pass
    the last board state. Play From Here mid-move forks at the board before the move (the one shown in the label). Leaving replay
    resets the auto-play button to ⏩.
  - **Import and Export** are also in the menu, under Replay Mode, so a fresh game can import and the live log can be exported
    without entering replay. Export is disabled until there is a move. The replay bar keeps its own buttons.
  - **Found on the way:** with Import in the menu, a replay can be imported while a live chain is resolving. The original then let
    the chain run on the replay's board. The import now waits for the chain to end, then opens (a new game in between drops it).
  - **Color count.** A new game first leaves replay and cancels the turn in progress, so a chain (or a replayed move) still
    resolving when the color count changes no longer runs on the new board, adds its chain score, or logs a move with no board.
  - **Saved colors.** `save()` catches storage errors. On load, a saved color that is not an integer 0x000000-0xFFFFFF loads as its
    default, a missing one is added, and unknown keys are dropped. The saved key order is kept, because it is the play order (the
    color count takes the first N), so a player's 0.9 save keeps the same colors in play.
  - **Particles** burst in the color the cube renderer last drew (`InstancedCubeRenderer.colorOf`), so they change when the Colors
    panel applies a change, and not before. `connectParticles` takes the renderer itself.
  - **Panels.** The Colors, Sounds and Collection panels and the shape toast are built with `createElement` and `textContent`
    (`el()` in `ui/dom.js`). The debug bar keeps `innerHTML`, as it shows no saved data.
  - **Sound previews** play the whole sound with Settings > Sound off. The recipe plays on a stand-in for the sound manager whose own
    switch is on, so the real switch never changes.
- 2026-12-02 (2.3): Tests. The differential tests now compare with the original only where it is right:
  - The replay session tries no jump, exit, fork or import while a move animates or a live chain resolves. The auto-play button is
    held to the auto-play state instead of to the original's button.
  - With sound off, a preview is compared with the original's preview with sound on.
  - The partial color map case moved to new tests of the fix.
  - New: replay interruptions in every way and phase, plus a random session that interrupts anywhere and checks invariants after
    every step; `Turn.cancel` at every timer of a chain; a new game mid-chain and mid-replay; bad saved colors; particle colors.
    `tests/e2e/backlog-fixes.spec.js` (game only) checks markup in saved data, the menu's Import and Export, and a color count
    change mid-chain in the page.
- 2026-12-02 (2.3): `ui-tour.json` re-recorded. Its diff is the new Import and Export buttons in the menu, plus whitespace: the
  rebuilt panels have no whitespace text nodes between tags, and lose a trailing space in two class names. With those three
  normalized away, the old and new recordings are identical in all 85 steps. `replay-tour.json` is unchanged. From now on,
  `REFERENCE=original` no longer matches the UI tour (the original has no Import and Export in its menu).
- 2026-12-02 (2.3): The smoke UI tour on the **original** page can still fail under load, because the original keeps the
  replay bug fixed here (a pending replay swap that survives leaving replay). It failed once in 2.3's full e2e run (92 of 93 passed)
  and passed 40 of 40 times alone. Our page no longer has the bug.
- 2026-12-02 (2.2, after 2.3): At the user's request, the site is published once a day instead of on every push to `main`.
  - A scheduled run (10:00 UTC, about 3 am Pacific) deploys only if `main` differs from the commit of the last successful
    Pages deployment (read from the deployments API), and only after the unit tests pass.
  - Pushes to `main` no longer run CI: every change reaches `main` through a PR whose CI was green.
  - A run by hand (`gh workflow run ci.yml`) makes the same check; `-f force=true` deploys regardless.
  - Note: GitHub turns off scheduled workflows in a public repo after 60 days with no activity in the repo. If the site stops
    updating after a quiet spell, re-enable the workflow in the Actions tab.
- 2026-12-02 (2.4, planned): At the user's request, an open-ended shape collection is now step 2.4, ahead of the gameplay fixes,
  which become 2.5. Every later step moves up by one (references in this file and `CLAUDE.md` updated).
  - The model is `original/shapecollector.html`, the user's flat 8×8 prototype. It is added to `original/` as a frozen reference.
    It is not served by the build and no test loads it.
  - Its idea: collect each match by its free-polyomino family, with bit fields for colors and orientations. On three walls, a
    group that crosses edges is unfolded flat, and a group that wraps the corner is a family of its own.
  - Two Backlog bugs (u-shape and U-shape, and matches missing from the stats) move into 2.4, because both are about
    classifying shapes.
- 2026-12-02 (2.2, after 2.4 was planned): At the user's request, the published game no longer loads the counter.dev analytics.
  Most of its traffic was the user's own. The Vite plugin that added it, and the deploy job's `ANALYTICS=1`, are removed.
  The frozen prototypes in `original/` still load the script, which is why the e2e tests keep blocking `cdn.counter.dev`. They
  are not published.
- 2026-12-02 (2.3, after 2.4 was planned): At the user's request, the menu's Export Replay and Import Replay buttons are removed:
  the replay bar already has both, and they made the menu much taller. As in 0.9, a game with no moves can't import until
  it has played one (replay mode needs a move). `ui-tour.json` re-recorded: in 84 of 85 steps the menu's text loses the two
  buttons, and nothing else changes. The e2e test of the menu buttons is removed.
- 2026-12-02 (2.4): Every live match is now collected by its **shape family** (`core/polyomino.js`, `core/families.js`), so the
  Collection never runs out. The choices made in this step:
  - **Family.** The free polyomino: the smallest signature of the 8 rotations and reflections, as in the prototype, so S and Z
    (and L and J) are one family. A group across one or two edges is unfolded flat across the edges it crosses, cut along one it
    does not cross. A group that crosses all three edges is a **corner family**, keyed by its 3D cells up to the 6 axis
    permutations, with 6 orientation bits instead of 8.
  - **Orientation frames.** Each wall is read the way the player sees it: up is up on the left and right walls, and the floor is
    read as if folded down below the right wall. The left/right and right/floor edges then join seamlessly, and the left/floor
    edge meets at a quarter turn (three right angles meet at a corner). A group crossing that edge has one side turned: the floor
    if it also crosses left/right, the left wall if it also crosses right/floor, else the side with fewer of its cells.
  - **What a family records** is one 32-bit number: colors (bit = index in `COLOR_KEYS`), orientations, and places (left, right,
    floor, folded). Saved under the new key `boxedIn_families` as `{sig: {n, b, d}}`, at most 1 s after a find and at once on
    `pagehide` or when the page is hidden. The reset dialog clears it. "This session" (since the page loaded) is kept in memory.
  - **Completions kept: all three.** Rainbow (every color *in play now*, so adding colors makes it incomplete again), every
    orientation, and every wall (left, right and floor; flat families only, so a shape too big for one wall can never complete
    it). Each gets a toast the first time, but never on the find that discovers the family (a square has every orientation at once).
  - **The 17 named entries.** Bridge, Trifecta and Panel Clear stay as awards, counted in `boxedIn_goals.shapes` as before and
    listed in the stats. The named shapes became names on families: Line (3)/(4)/(5), Elbow (new: 0.9 never counted the 3-cube
    corner), Square, T-, S- and L-Shape, Plus, U-Shape (0.9's c- and u-Shape), Big U (C- and U-Shape), and the other pentominoes by
    letter. Other families are named by size ("6-cube shape", "4-cube corner"). Blob is gone. The two Backlog bugs are fixed: the
    u-shapes are now the c-shapes' families, and every match counts in `totalMatches` and `totalCubesCleared`.
  - **0.9 saves.** When nothing is saved under `boxedIn_families`, a 0.9 save's named shapes seed the families: counts add up (L
    with J, c with u), discovery order follows the earliest `firstDate`, and colors, orientations and places start empty. The 0.9
    named shapes stay in `boxedIn_goals` untouched and are no longer counted; new saves hold only the three awards there.
  - **Toasts.** Each award the first time, each completion, and each new family up to 5 cells, named, or at the corner. Other new
    families share one "+N new shapes" toast, and so does every new family while 2 toasts already wait (`COLLECTION` in
    `config.js`). In the UI tour, three moves first queued 9 toasts (about 25 s); the cap makes that 6.
  - **Collection panel.** One card per family: the shape drawn (corner families in 3D, from the camera's direction), its name,
    color pips for the colors in play, orientation pips (rotations | reflections), the walls it was found on, its count and its
    completion badges. All Time / This Session tabs, Most Found / Newest / Completion sorts, a size filter, and a summary line.
    Cards are built with `el()` and rendered 48 at a time as the list scrolls.
- 2026-12-02 (2.4): Score and RNG do not change. The fixtures were re-captured because progress now records more. A script compared
  the old and new files: everything but each case's `progress` is identical, and within it only `totalMatches` and
  `totalCubesCleared` changed (in 78 of 81 cases), the shapes are the three awards with unchanged counts, and the families are new
  (1,321 records). The fixtures now record the families too, one per line, and headless parity checks them for every case.
- 2026-12-02 (2.4): Tests.
  - New unit tests check families from first principles rather than against `shapecollector.html` (no test loads it): every fixed
    polyomino up to 7 cells groups into the 1, 1, 2, 5, 12, 35, 108 free ones, and orientation bits split evenly among a family's
    members. 3,000 random connected groups across the edges unfold with exactly their board neighbors, and corner families
    agree under all 6 symmetries. The 0.9 mapping is checked against 0.9's own `classifyShape` for every polyomino on a wall.
  - `shapes.test.js` is gone with `classifyShape`. The `Progress` differential test against the original now leaves out
    `recordMatch` (new behavior, tested on its own) and `getSortedGoals` (removed), and loading compares everything but the
    named shapes a save lacks (the defaults now hold only the awards).
  - `ui-tour.json` re-recorded: the game state is identical in every step. The changes are the Collection's panel and controls,
    progress storage (awards only, every match counted: 51 cubes become 73 after six moves) and the new families key, and the
    toasts. The tour now also clicks the new sorts, the session tab and the size filter.
  - `saved-data` now compares the game's Collection with a recording (`saved-data.json`: a real 0.9 save becomes 5 families),
    and everything else with the original live, as before. Its 0.9 save now gets dates that tick per `new Date()`. With the real
    clock, two shapes found in the same millisecond tied, and the families' order changed between runs (seen while recording).
  - `smoke-game` checks the new panel on the game. New `collection.spec.js` (game only): a 531-family collection rendering page by
    page, the size filter and sorts, a 0.9 save's families, a find that only `pagehide` saves, and reset.
- 2026-12-03 (2.5): **The smart refill works.** `Board.applyGravity` now gives each refill's final cell with the wall's real
  fixed coordinate (-1) instead of 0, so `pickSmartColor` sees neighbors on the same wall, not only across an edge.
  `pickSmartColor`, `wouldCreateMatch` and `isAdjacentToPosition` are unchanged, and each refill still makes `colors.length`
  RNG calls, but it picks other colors. So boards differ from the first deal on (`settle` refills too), and so does the RNG stream.
  The effect, measured over the fixtures' 3,240 scripted moves (80% picked to match):

  | per matching move     | before | after |
  |-----------------------|--------|-------|
  | rounds (combo level)  | 2.39   | 2.12  |
  | chains of 2+ rounds   | 43.8%  | 40.8% |
  | cubes cleared         | 13.2   | 10.8  |
  | groups matched        | 3.42   | 2.78  |

  Score per move fell from 115.5 to 74.4 (−36%): fewer free cascades. Step 2.8 should set its level thresholds with this rate.
- 2026-12-03 (2.5): **Nothing scores before the first click.** No bonus (0.9 still scored Boxed In and Triple Threat) and no chain
  score. Only the load-time check runs before a click, on a board that is already settled, so players never saw the difference.
- 2026-12-03 (2.5): **Replay format 2.** The move log gains `version: 2` after `maxWindow` (`REPLAY_FORMAT_VERSION` in
  `game/replay.js`). At the user's request, the plan to keep 0.9 replays importable is dropped: nobody relies on old replay files.
  Import refuses any other version (0.9's files have none, so they count as format 1) with a console warning. The version is
  bumped whenever the same moves would play out differently. `CLAUDE.md`'s replay rules are updated to match.
- 2026-12-03 (2.5): Tests.
  - Fixtures re-captured (`--check` reproduces them). `PARITY_TARGET=/original/boxed-in.html` no longer plays them.
  - Differential tests now compare with **the original plus the 2.5 changes**, applied to its source as patches that must each
    match exactly once; the frozen file is untouched. Unit tests patch the turn flow's scoring (`TURN_PATCHES`) through the new
    `patches` argument of `loadOriginalFunctions`. `render-parity` and `saved-data` serve the original with the refill fix
    (`patchOriginal`, `ORIGINAL_REFILL_FIX` in `tests/e2e/driver.js`), so both pages deal the same board. Without that patch
    `render-parity` fails in 18 of its frames.
  - The replay differential session seed 11 became 13: with the new boards, seed 11's session never auto-played.
  - New tests: every refill asks for its own final cell; a refill avoids a match with neighbors on its own wall where 0.9's
    lookup saw none; no bonus and no chain score before the first click; import refuses formats 1 and 3.
  - `ui-tour.json` re-recorded. What changed is board, RNG, score, combo, blocks counter, popups, toasts, notes, saved progress
    and the Collection, all from the new boards; the UI is otherwise the same. `replay-tour.json` re-recorded: the tour now imports
    the game's own export (format 2) and first checks that `replay-0.9.json` is refused and changes nothing. `REFERENCE=original`
    no longer matches it. `saved-data.json` re-recorded: the patched original plays the re-picked fixture moves, and its 0.9 save
    still becomes 5 families.
  - Mutation check, each caught: the right wall's refill passing 0 again (65 tests fail), corner bonuses before the first click (4),
    the chain score before the first click (7), and versionless files importing again (1).
- 2026-12-03 (2.6): **How to Play.** A screen in the style of the other panels.
  - **What it covers:** swapping (with a drawing of the corner showing a pair of neighbors across each edge), matching N or more,
    chains and how they score, the five bonuses with their points, the Collection, and endless play with the replay keys.
  - **It always matches the game:** the text is rebuilt each time the screen opens, from the rules in play (match size, swap
    mode) and the points in `config.js` (`ui/how-to-play.js`).
  - **When it shows:** it opens by itself on load until it has been closed once, recorded in the new setting `howToPlaySeen`
    (`boxedIn_settings`, default false). The menu's new ❓ How to Play button opens it after that, over the menu.
  - **0.9 players see it once too:** their saved settings lack the key. Decided on purpose: the game has changed since 0.9 (the
    Collection), and one tap closes it. Their other settings load unchanged (tested).
  - **Out of the way of play:** while it is open, clicks never reach the board. It closes with Got it, ✕, Escape, or a click or
    tap outside the panel, and that click does not select the cube under it. Closing it is not a first click: scoring still
    waits for a click on the board. The Got it button is 44 px tall for touch. Checked by eye at 1280×800 and on an iPad
    (portrait and landscape).
- 2026-12-03 (2.6): Tests.
  - Unit tests: the content's sections, and that it follows the match size, the swap mode and `SCORE`. The settings differential
    test against 0.9 now leaves out settings added since 0.9 (`SETTINGS_ADDED`) and checks that they load their defaults.
  - New `how-to-play.spec.js` (8 tests, at 1920×1080 so that part of the board lies outside the panel).
  - Other tests that write `boxedIn_settings` set `howToPlaySeen` (`HELP_SEEN`). `smoke-game` opens and closes the screen
    from the menu. `ui-tour.json` re-recorded: in all 89 steps the only changes are the menu's new button and the saved key.
  - Mutation check, each caught: a click outside the panel reaching the board, closing without recording it, the screen not
    blocking the board (caught once the panel-click test clicked over a cube; at first it clicked an empty spot), opening at
    every load, and a title that ignores the match size.
- 2026-12-03 (2.7): **Personal records.** Three records, each the best single live move by one measure:
  - **Best move** by points: everything the move scored, its bonuses plus its chain score. The turn flow now reports it as
    `movePoints` on `CHAIN_END`. New stat `bestMovePoints`.
  - **Best combo**, the longest chain: the existing `maxCombo`, still raised by `updateMaxCombo` as in 0.9.
  - **Most cubes** cleared in one move: new stat `bestMoveCubes`.

  The two new stats are added to `boxedIn_goals` with default 0. A 0.9 save never kept its best move, so its points and cubes
  records start at 0, and the Collection shows them as "—" until a move sets them. Moves before the first click and replayed
  moves set no record. Nothing about scoring, the board or the RNG changes.
- 2026-12-03 (2.7): **Celebration.** A move that beats records shows a "🏆 NEW RECORD" card under the HUD, with one line per
  record and how much it beat it by (like the combo teaser's "new record +N", which still shows during the chain). It stays 3 s
  (real time), and the new New Record fanfare plays (Sounds panel; saved as `sndRecord`, default on, so 0.9 saves get it on).
  - **Not every record is celebrated.** A new player's first moves set every record from 0, so a record is celebrated only
    once the value it beats is at least 200 points, a combo of 3 (the teaser's threshold) or 15 cubes (`RECORDS.celebrateFrom`
    in `config.js`). Smaller records are kept quietly.
  - Text Popups off hides the card; the fanfare has its own toggle.
  - The Collection's stats list Best Move and Most Cubes in a Move beside Best Combo, and the how-to-play screen's last
    section mentions the records.
  - Checked by eye at 1280×800 and on an iPad viewport (834×1194). See the Backlog for the card on short windows.
- 2026-12-03 (2.7): Tests.
  - Fixtures re-captured: the only change in all three files is the two new stats in each case's final progress. For all 81
    cases, `bestMovePoints` equals the largest per-move score difference in the fixture's own steps.
  - `saved-data` (planned in 2.1 as converted in this step): what loading a 0.9 save shows in the Collection, stats included,
    was already compared with `saved-data.json` since 2.4; it gains the two record rows. The Sounds panel is now compared row by
    row: the original's rows, then New Record, on.
  - Differential tests: the turn test leaves the two new stats out (its log of progress calls, `updateMaxCombo` and `save`, is
    unchanged), the progress test adds them to the original's stats, and the sound and settings tests list New Record and
    `sndRecord` as added since 0.9.
  - New `tests/unit/records.test.js`: `movePoints` is the score the move added, records are the best of every live move and saved
    with the lifetime score, ties do not count, and what is celebrated, against a model over 150 moves. New
    `tests/e2e/records.spec.js` (game only): the card and fanfare in the page, Text Popups off, the Collection's records, a 0.9
    save. `smoke-game` expects the new sound row. `ui-tour.json` re-recorded: the changes are the two stats in saved progress,
    `sndRecord` in saved settings, the New Record row and the two stat rows; game state, popups, toasts and notes are unchanged
    (the tour's records start at 0, so none is celebrated). `replay-tour.json` is unchanged.
  - Mutation check, each caught: records read after they are raised (1 unit test fails), the chain score left out of
    `movePoints` (82: all 81 headless parity cases and a records test), the celebration threshold off by one (2), and
    Best Move showing the cubes record (`records.spec`).
- 2026-12-03 (2.8): **Levels.** The lifetime score sets a level, shown on the HUD under the score with a bar toward the next.
  - **Thresholds:** level L takes 300 × (L−1)·L/2 points (`LEVELS.pointsPerStep` in `config.js`, `core/levels.js`), so each
    level costs 300 more than the one before: level 2 at 300, 5 at 3,000, 10 at 13,500, 20 at 57,000. No cap. Default settings
    score about 40 points a move (the fixtures' `c6-m4-moore` cases, after 2.5), so level 2 comes in about 8 moves, level 5
    in about 75 and level 10 in about 340.
  - **Saved** as the new stat `level` in `boxedIn_goals`. A save without it, such as 0.9's, starts at the level its
    lifetime score has earned (a 0.9 player with 60,000 points opens at level 20).
  - **It never goes down.** Replay's Play From Here adopts an older score, and the lifetime score follows it; the level stays.
    The bar is then empty until the score catches up. Reset Progress sets it back to 1.
  - **Collection progress does not count** (the question 2.4 left here): the level is the lifetime score's alone, as the
    roadmap planned, so it is simple to read and to predict.
  - **Level-up:** the HUD's level glows and a toast says what the level unlocks ("Level 3! Unlocked: Nebula starfield,
    Neon palette") or when the next reward comes. The toast goes ahead of the shape toasts waiting; like any waiting toast it
    counts toward 2.4's cap, so a find that follows it may join the shared "+N new shapes" toast.
- 2026-12-03 (2.8): **Rewards**, all cosmetic (`core/rewards.js`): 4 color palettes, 3 cube styles and 3 starfields, at
  levels 2 to 20. Each kind has a Classic choice open from level 1 that is exactly 0.9's look, and Classic is the default,
  so nobody's game changes until they choose (and `render-parity` is unchanged).

  | level | reward | | level | reward |
  |---|---|---|---|---|
  | 2 | Nebula starfield | | 10 | Glossy cubes |
  | 3 | Neon palette | | 12 | Ember starfield |
  | 4 | Matte cubes | | 14 | Sunset palette |
  | 6 | Aurora starfield | | 17 | Glass cubes |
  | 8 | Pastel palette | | 20 | Ocean palette |

  - **Choosing:** a new ⭐ Level & Rewards panel in the menu shows the level and its progress and every reward, locked ones
    with their level. It closes like How to Play (✕, Escape, a click outside that never reaches the board).
  - **A palette sets the eight cube colors**, saved in `boxedIn_colors` as if picked in the Colors panel, which can still edit
    them. In every palette no two colors are closer than 80 (RGB distance; Classic's closest pair, yellow and orange, is 86).
  - **Cube style and starfield are settings** (`cubeStyle`, `starfieldStyle` in `boxedIn_settings`, default `classic`). A
    choice is used only while unlocked: after Reset Progress the game draws Classic, and the choice comes back with the level.
    Reset Progress leaves the colors alone: they belong to the Colors panel, which has its own reset.
  - Starfields recolor the stars in place, each keeping its random shade, so no new random numbers are drawn.
  - Checked by eye at 1280×800 and on an iPad viewport (834×1194): the HUD row, the panel, and every kind applied (Neon,
    Glossy, Aurora; Ocean, Glass, Ember).
- 2026-12-03 (2.8): Tests.
  - Fixtures re-captured: the only change is the new `level` stat in each case's final progress, which equals the level of its
    lifetime score in all 81 cases (levels 1 to 15).
  - `ui-tour.json` re-recorded: `level` in saved progress, `cubeStyle` and `starfieldStyle` in saved settings, the menu's new
    button, and the tour now reaches level 2: one more toast ("Level 2! Unlocked: Nebula starfield", shown second) and its
    jingle's 4 notes; with it waiting, "New! Line (3) discovered" becomes a "+1 new shape" toast (2.4's cap). Game state is
    unchanged. `replay-tour.json` and `saved-data.json` are unchanged.
  - Differential tests leave out what was added since 0.9: the turn test the `level` stat, the progress test adds it to the
    original's stats (at the level of the save's score), the settings test the two style settings, and the starfield test
    the new `userData.shades`.
  - New `tests/unit/levels.test.js` (thresholds, a 0.9 save's level, rises in live play and never back down, the rewards
    list and palettes, palette, starfield and cube style applied) and `tests/e2e/levels.spec.js` (game only). The dev test
    hook gains `look()`: the cubes' material and the starfield's tints. `smoke-game` opens the new panel.
  - Full e2e run: 107 of 109 passed; `ui-parity` (the known toast timing, Backlog) and the new level toast test failed under
    load and passed alone. That test assumed it could count waiting toasts from the ones shown; it now checks timing that
    holds under load (passed 9 of 9 at 6 workers).
  - Mutation check, each caught: a 0.9 save kept at level 1 (3 unit tests fail), the level going back down (2), a locked
    reward used anyway (1), the starfield recolored without each star's shade (1), and the level-up toast queued behind the
    others (`levels.spec`).
- 2026-12-03 (2.9): **Settings cleaned up.**
  - **The Effects row only opens the Effects panel.** Its toggle switched spinning cubes alone (shown "Off" by default, so
    it read as every effect being off), and its "…" opened the panel. The row now holds one button, "✨ Customize…", that
    opens the panel, where Spinning Cubes already has its own toggle. Chosen over making the row a master switch for every
    effect, like the Sound row: that would be a new setting whose meaning overlaps the panel's toggles, and 2.11's
    `prefers-reduced-motion` is the place to turn motion off at once. The opening button plays no click, as 0.9's "…" did not.
  - **`flairEnabled` is removed.** 0.9 saved it and loaded it into the Effects object (`enabled`), and nothing read it. It is
    no longer a default, and loading a save drops it (`REMOVED_SETTINGS` in `persistence/settings.js`), so the next save
    leaves it out; loading alone writes nothing. Every other setting loads as before.
  - **Changing the color count keeps the lifetime score**, and with it the level and the records, by design (2.0): it deals a
    new board and starts a new replay log, as before. Now tested in the page.
- 2026-12-03 (2.9): Tests.
  - The settings differential test against 0.9 drops the removed settings from what the original loads (`SETTINGS_REMOVED`),
    and a 0.9 full save now includes `flairEnabled: true`. New unit test: a 0.9 save loses `flairEnabled` at its next save and
    keeps everything else, and the Effects object has no `enabled`.
  - New `tests/e2e/settings.spec.js` (game only): the Effects row has one button, which opens the panel and changes no
    setting; a 0.9 save with `flairEnabled` loses it at its next save; a color count change deals a new board and keeps the
    score, level and records on the HUD, in progress and in saved progress.
  - `ui-tour.json` re-recorded: the tour no longer clicks `toggle-flair` (2 of 89 steps gone), the Settings panel's text shows
    the new row, saved settings lose `flairEnabled`, and the notes lose those two clicks (150 and 300 Hz each). A script
    compared the old and new recordings with these normalized away: identical in all 87 remaining steps, toasts included.
    `smoke-game` toggles `toggle-flair` on the original only. `saved-data` no longer reads the Settings row's text (0.9's
    showed the spinning choice, which it still compares in the Effects panel). `replay-tour.json` and `saved-data.json` are
    unchanged.
  - Full e2e run: 110 of 112 passed. The two failures were `collection.spec` tests, which passed alone and 18 of 18 times at
    6 workers on this branch; on `main` the big-collection test fails under the same load (Backlog).
  - Mutation check, each caught: loading keeps `flairEnabled` (3 unit tests and `settings.spec` fail), the Effects object
    keeps `enabled` (1), the Effects button also switching spinning cubes (2 in `settings.spec`), and a color count change
    zeroing the game's score (`settings.spec`, once the test also read the game's score and not only the HUD and saved
    progress, which change only at the next move). Checked by eye at 1280×800 and on an iPad viewport (834×1194).
- 2026-12-03 (2.10): **three.js 0.187.0** (the current release; r128 before), pinned exactly. The game looks as it did:
  `render/legacy-look.js` undoes, with the release that made each change, what three now does differently with the same scene:
  - **Colors:** color management off and output unconverted (r152 made hex colors sRGB, converted to linear and back).
  - **Lights:** intensities × π (r155 dropped the factor of π that r128's "legacy lights" applied).
  - **Additive blending** (stars, particles, match flash): r128's `SRC_ALPHA, ONE` for alpha too, through CustomBlending
    (since r178 additive adds alpha at weight ONE, which darkened the page around stars on the transparent canvas).
  - **Shadows:** r186 removed PCFSoftShadowMap. PCFShadowMap with `shadow.radius` 1.5 comes closest; 0.9's radius 2 was
    ignored by the soft filter. Measured against the original (mean of each pixel's largest channel difference, of 255; largest):
    radius 1: 0.074, 36; 1.25: 0.052, 31; **1.5: 0.043, 24**; 1.75: 0.048, 21; 2: 0.065, 28; 3: 0.164, 52.
  - **Bounds:** since r151 three sorts transparent objects by a bounding sphere computed once and kept, and an InstancedMesh
    also uses its sphere (around its instances) to cull it and to skip raycasts. The cubes move, so the spheres went stale:
    **a click on a cube outside its color's sphere found nothing** (unit tests reproduce it), and Glass cubes and particles
    were drawn in another order. Cube meshes, particles and stars get an endless sphere at the origin: r128's behavior.
- 2026-12-03 (2.10): **How close.** Unconfigured, 0.187 changed about a quarter of every frame's pixels (dim cubes, dark
  star halos). With the settings above, `render-parity`'s 17 frames differ from the original's by 0.043 on average and
  24 at most, only in the shadows in the grooves between cubes. The rewards, compared with `main` (r128) the same way: Glossy
  0.041 and 24, Glass 0.043 and 24 (3 to 5 and 163 before the bounds fix), Matte 0.075 and 33 (r128 lit Lambert per vertex,
  the current release per pixel; accepted). Checked by eye at 1280×800 and 834×1194 beside `main`, with a click selecting
  the same cube. No console warnings. The bundle grows from 565 to 636 kB minified (142 to 163 kB gzipped), under the 700 kB limit.
- 2026-12-03 (2.10): Tests.
  - **`render-parity` converted to a recording of the game** (2.1's plan): a hash of each frame in
    `tests/fixtures/golden/render-{defaults,flair,glass}.json`, about 1 kB each (the PNGs would be about 10 MB per
    recording, five times the repo). On a mismatch the frames are written to the test's output folder. A new game-only
    variant draws Glass cubes and the Ember starfield. `REFERENCE=original` compares with the original live and requires
    every frame to look the same: largest channel difference ≤ 32, pixels off by more than 8 ≤ 0.25%, mean ≤ 0.1.
  - The harness gives three's own `Math.random` calls (object UUIDs, a different number in each release) their own stream,
    so both pages place the same stars.
  - The original still loads r128: the tests serve it from the new dev dependency `three-r128` (`npm:three@0.128.0`,
    byte-identical to the CDN file), since 0.187 has no `three.min.js`.
  - The starfield differential test compares the blend function each side draws with, on its own three.js.
  - New `tests/unit/three-upgrade.test.js`: each setting above, endless bounds, and picking every cube as the board moves.
  - Unchanged: `fixtures:capture --check` reports all three fixture files the same, and the tour recordings pass as they were.
  - Full e2e run: 113 of 113 passed.
  - Mutation check, each caught: lights without the π (1 unit test; `render-parity` against the original and the recording),
    the starfield back on three's AdditiveBlending (2 unit tests), cube meshes with three's bounds (3), color management
    left on (1), the cursor 5% too big (`render-parity` against the recording and the original, frames written), and
    shadow radius 3 (`render-parity` against the original: 52 of 255).
- 2026-12-03 (2.11): **Reduce Motion**, a new row in Settings › Effects: **Auto** (the default: follows the system's
  `prefers-reduced-motion`, also when it changes during play), **On** or **Off**. Saved as `reduceMotion` in
  `boxedIn_settings` (`auto`, `on`, `off`); a save without it, such as 0.9's, loads Auto. While motion is reduced:
  - **Stopped:** spinning cubes, particles, and the stars' drift. Spinning Cubes and Particles show Off and cannot be
    changed there; their saved choices come back when motion is no longer reduced.
  - **Held steady:** a matched cube's 2 Hz pulse (it inflates and shrinks as before), the match flash's pulse (at the
    middle of it, 0.275 opacity), and the selection cursor's glow (0.4).
  - **Fades in place:** bonus popups (in their slot, untilted), the +N, the chain score, the combo multiplier (no throb,
    no exit scale), the NEW RECORD card, the toast (no slide up) and the level-up (no grow). Text Popups still turns
    the popups off altogether.
  - **Kept:** cubes still slide to their places, since that shows where they went; the score still counts up.
  - Chosen over following only the system: some players want calm on a system that does not ask for it, or the reverse.
  - Nothing touches the rules, the timings or the game RNG: the fixtures re-capture the same.
- 2026-12-03 (2.11): **Colorblind-safe palette**, open from level 1 beside Classic in Level & Rewards (an accessibility
  choice, not a reward, so it is never announced on a level-up), and a "Colorblind-safe" button in the Colors panel that
  applies it at once, like Reset Defaults. The letters and numbers on the cubes stay for anyone who needs them.
  - **Colors:** the Okabe–Ito palette, each color moved at most ΔE 12 (CIELAB), gray kept neutral and every color
    light enough for the dark board (L* ≥ 45), tuned by a search so that under simulated protanopia, deuteranopia and
    tritanopia (Machado 2009, full severity) its closest pair is ΔE 23.2 apart. Plain Okabe–Ito's is 16.1, and its yellow
    and orange are 78 apart in RGB, under 2.8's rule of 80 for every palette. Classic's closest pairs: red and green
    ΔE 10.6 with deuteranopia (6 colors), green and orange 6.0 with protanopia (8 colors).
  - The Colors panel's footer buttons lose a little padding so its three labels stay on one line.
  - Checked by eye at 1280×800 and on an iPad viewport (834×1194): the Effects panel (Auto (On) holding two toggles off,
    and Off), the Colors panel, Level & Rewards, and the board in the new palette at 8 colors.
- 2026-12-03 (2.11): Tests.
  - New `tests/unit/accessibility.test.js`: the choice (Auto, On, Off) against the system, following the system as it
    changes, `fadeInPlace`, and each thing that stops or holds steady (cube spin and pulse, match flash, cursor glow,
    particles, star drift); the palette against simulated color blindness at 3 to 8 colors (`tests/unit/color-vision.js`),
    beside Classic, and close to Okabe–Ito.
  - New `tests/e2e/accessibility.spec.js` (game only): Auto from `page.emulateMedia` at load and mid-game, the choice
    saved and kept over a reload, Reset Defaults back to Auto, held toggles (a touch on one changes nothing); eleven
    fixture moves with every `Element.animate` call recorded: with motion reduced no particles, still stars, and every
    popup (+N, chain score, combo, bonus, record card) holding one transform; with it not reduced, all of them move;
    the toast and level CSS; the palette from both panels. The dev test hook gains `motion()`.
  - `ui-tour.json` re-recorded: the Colors panel's new button and the Effects panel's new row in the panels' text, and
    `reduceMotion: "auto"` in saved settings. A script compared the old and new recordings with these removed: identical
    in all 87 steps, toasts and notes included. `replay-tour.json`, `saved-data.json` and the render frames are unchanged.
  - `saved-data` reads the Reduce Motion row apart (a 0.9 save shows Auto (Off)); `smoke-game` clicks the new button and
    row and counts 4 open choices in Level & Rewards; the settings differential test adds `reduceMotion` to the settings
    added since 0.9.
  - `fixtures:capture --check`: all three fixture files the same. Full e2e run: 119 of 119 passed. (In an earlier partial
    run beside other jobs `replay-parity` timed out at a step; it passed alone, as the roadmap's rule 9 expects.)
  - Mutation check, each caught: Auto ignoring the system (2 unit tests), the match flash still pulsing (1), particles
    still spawning (1), a bonus popup still flying (`accessibility.spec`), the toast still sliding (`accessibility.spec`),
    and Reset Defaults not re-applying the system's choice (`accessibility.spec`).
- 2026-12-03 (2.12): **Touch targets.** On a touch screen (`(pointer: coarse)`: tablets and phones) every control is at
  least 44 × 44 px, Apple's minimum (Google's 48 dp is 44 to 48 px on these screens): the buttons in every panel and the
  reset dialog, each panel's ✕ (its glyph stays put, its target grows around it), the sound previews, the color inputs,
  the Collection's sort buttons and size filter, and the replay bar. A mouse keeps 0.9's sizes: everything is in the new
  `src/styles/tablet.css`, last in the cascade, under that media query. Safari keeps a native `<select>` at its own
  height whatever the CSS, so on touch the size filter is drawn without the native look, with its own arrow (WebKit
  found this; Chromium honors `min-height`).
  - **Settings** rows sit a little closer on touch, and in landscape the panel has two columns: the rows on the left, the
    Replay, Collection, Level & Rewards and How to Play buttons on the right. In one column the panel needs 626 px, and an
    iPad mini in landscape leaves Safari's page about 694 (768 less the status and address bars): the last three buttons
    were below the fold.
  - **The replay bar** wraps instead of squeezing its buttons: on a narrow touch screen the slider and move label take a row
    of their own (a phone takes three rows). `ui/replay-bar.js` measures the bar into `--replay-bar-height`, and on touch
    the move indicator and the toast sit above it.
  - **The controls line** under the board reads "Tap a cube, then tap a neighbor to swap…" on touch, without the keys
    (R, Space), which a tablet has none of. It shows in portrait only: in landscape the board reaches the bottom of the
    screen and the line crossed its bottom cube. It also hides behind the replay bar.
- 2026-12-03 (2.12): **The NEW RECORD card** now sits in the top left corner, beside the title and level with the menu
  button, whenever it fits there (`fitsBesideTitle` in `ui/records.js` measures the title's text). That is every tablet
  and desktop window; on a phone in portrait it stays under the HUD as in 2.7. Under the HUD it covered the top cubes in
  landscape on a tablet and on a short desktop window (Backlog, from 2.7). In the corner it grows from its top left
  corner; reduced motion still only fades it.
- 2026-12-03 (2.12): **The Collection's stats fold away** under a "Stats & Records" row, closed each time the page loads
  (a `<details>`, so it opens by tap, click or keyboard): the cards get the room (Backlog, from 2.4). On an iPad mini in
  landscape the list shows two full rows of cards with the stats folded, against one and a half before.
- 2026-12-03 (2.12): **Tests.** New `tests/e2e/tablet.spec.js` (game only), on emulated tablets at the size Safari leaves
  the page (iPad mini and iPad Pro 11, portrait and landscape) and a phone: every control a tap can reach in every panel,
  the reset dialog and the replay bar is at least 44 px; Settings fits without scrolling; a move across the floor/right
  edge in portrait and one across the left/floor edge after turning to landscape, by taps alone, play out as the fixture
  says (and on a phone); a drag selects nothing; the Collection list scrolls by touch and its stats open with a tap; the
  record card is beside the title with no cube within 30 px of it (under the HUD on a phone); the replay bar's buttons all
  on screen with the indicator and toast above it; the controls line; and with a mouse, 0.9's sizes and keys.
  - The same spec on Playwright's WebKit (by hand, not in the config): all pass except the drag and scroll tests, which
    use Chromium's touch protocol.
  - `saved-data` opens the stats fold before reading the stats. `ui-tour.json` re-recorded: a script compared it with the
    old recording with "Stats & Records" taken out (its 9 places in the Collection's text): identical. The fixtures,
    `replay-tour.json`, `saved-data.json` and the render frames are unchanged.
  - Full e2e runs: 133 or 134 of 135 passed. `replay-parity` failed in each (a step read mid-animation, Backlog) and
    `smoke-game`'s tour of the original once (its R key late to open the replay bar); both passed alone.
  - Mutation check, each caught: the card never in the corner (3 tests; also with the class and title checks taken out,
    by the cube check alone), no touch minimum sizes (4), the bar's height not measured (2), Settings in one column in
    landscape (1, once the viewports were Safari's rather than the screen's), touch sizes for a mouse too (1).
  - **Not done here: a real tablet.** Everything above is emulated (Chromium and WebKit with touch). The PR lists what to
    check on a real iPad before merging.
- 2026-12-03 (2.13): **Release 1.0.** `package.json` is at 1.0.0 and the page title reads "BOXED IN 1.0" (0.9's read
  "BOXED IN - build 0.9"); nothing else in the game changes, so no recording changes. The README is rewritten for players
  (how to play, settings, keys, what 1.0 adds to 0.9) with a short section for development, and sends feedback to the
  repository's issues. The tag `v1.0.0` was to go on this step's commit; it moved to 2.14's (below).
- 2026-12-03 (2.13): **The playtest checklist, run by a script with real input** (clicks, taps and keys through the page,
  the test hook only to find cubes and pick moves that match), with screenshots reviewed by eye. Desktop at 1440×900 in
  Chromium; the iPad mini at Safari's page size in portrait and landscape and a phone (390×844) in WebKit; the iPad Pro 11
  in landscape in Chromium. On each: the how-to-play screen on a first visit and not on the next, select, deselect, an
  invalid swap (no change, a sound), 14 to 70 moves including a swap across each of the three edges, the +N and chain
  popups, toasts for new shapes, completions and levels, every panel (Settings, Effects, Colors and the colorblind-safe
  palette, Sounds with a preview, the Collection with each sort and its stats, Level & Rewards, How to Play), settings
  kept over a reload, a color count change that deals a new board and keeps the score, and the replay bar (step, jump,
  auto-play, slider, speed, export, Play From Here, import, exit). On desktop also the replay keys, the debug bar and two
  window resizes. Every check passed with no page errors. The four bonuses the checklist
  names (Smart Move, Line Clear, Triple Threat, Boxed In) all fired across the runs; Panel Clear, a whole wall at once,
  is too rare for live play and for the fixtures, and unit tests cover it (`scoring.test.js`, `turn.test.js`).
  The production build served at `/boxed-in/` loads without errors in Chromium and WebKit.
  Full e2e run: 134 of 135 passed; `replay-parity` failed (a step read mid-animation, Backlog) and passed alone.
  - **Real devices:** the user played the 2.12 build in portrait on an iPhone and it worked well, which closes Phase 1's
    "touch input on a phone" in portrait. Landscape on a phone is unchecked (Backlog). No real tablet was available:
    the tablet results are emulated.
  - **Found, left for later (Backlog):** with a mouse, Settings scrolls in windows under about 990 px tall, so How to Play
    is below the fold on most laptops; on an iPad mini in landscape the top corner cube covers the level bar; Escape
    closes only the newer panels; the controls line asks for feedback with nowhere to leave it. None of these blocks
    play. They were not fixed here, because a release step changes no visuals.
- 2026-12-03 (2.14): **Escape closes the panel on top**, every panel alike: Settings, the Collection, Colors, Effects,
  Sounds, Level & Rewards, How to Play and the reset dialog (before, only the last three, from 2.6 and 2.8). One press
  closes one panel, by clicking its ✕ (`ui/escape.js`), so it closes exactly as the ✕ does: a panel opened from Settings
  goes back to Settings, the reset dialog back to the Collection without resetting, How to Play is marked seen. The order
  is the page's stacking (z-index, then page order), and a unit test checks it against the CSS and `index.html`. In replay,
  Escape closes an open panel first and leaves replay only when none is open (before, it left replay with Settings still
  open). Typing in a form field still keeps Escape.
- 2026-12-03 (2.14): **A fade under a panel's list while there is more below.** Asked in 2.13's PR: the user accepts a
  scrolling Settings panel as long as something shows there is more, and chose a fade over horizontal paging and over two
  columns with a mouse. macOS and iPadOS hide scrollbars until a list scrolls, and Settings in a 1440×900 window ended
  cleanly under Level & Rewards with How to Play out of sight. Each of the seven scrolling lists (Settings, Collection,
  Colors, Effects, Sounds, How to Play, Level & Rewards) gets `more-below` while it can scroll further down
  (`ui/scroll-fade.js`, on scroll, resize and content changes), and `styles/panels.css` masks its bottom 80 px. 48 px was
  tried first: Settings breaks between two rows, so the fade fell mostly on padding and was hard to see. At the end of a
  list the fade goes and the last row shows whole. Checked by eye in Chromium and WebKit.
  - Tests: `tests/unit/panels.test.js` (the Escape order against the CSS and the page, that it covers every overlay that
    blocks the board, the keyboard giving Escape to a panel before replay, `hasMoreBelow`, the fade's CSS covering every
    scrolling list) and `tests/e2e/panels.spec.js` (14 tests, real keys and scrolling). No recording changes: the tours
    record the lists' contents, not the lists' own classes.
  - Mutation check, each caught: Settings above Effects in the Escape order (2 unit tests, 2 e2e), Escape closing a panel
    and leaving replay too (1 unit, 1 e2e), the fade ignoring the scroll position (2 unit, 3 e2e), no ResizeObserver so an
    opening panel never updates (2 e2e), How to Play keeping its own Escape listener so one press closes two panels (2 e2e,
    one of them 2.6's `how-to-play.spec`).
  - Full e2e run: 148 of 149 passed; `replay-parity` failed (a step read mid-animation, Backlog) and passed alone.
- 2026-12-03 (2.15): **A stuck board reshuffles.** Asked by the user after the 1.0 tag; numbered 2.15 because it makes
  endless play hold up rather than adding a mode. A board is stuck when no legal swap, under the swap mode in play, makes a
  match (swaps that match nothing are still allowed, as in 0.9). On fresh deals that happened in 0% of games with the
  defaults (8-Neighbor, Match 4+, 6 colors), up to 8% with Match 4+ and 4-Neighbor swaps, and 12–36% with Match 5+, 6–8
  colors and 4-Neighbor swaps (200 deals each). The user chose an automatic reshuffle over a Shuffle button and over only telling the player.
  - **When.** At the end of every turn (`Turn.processMatches`, once no match is left), live and in replay, and when a new
    game is dealt (`Board.reset`, at once and with no notice, so a game never starts stuck). One reshuffle a turn at most.
    A Settings change (Match Size, Swap Mode) that leaves the board stuck reshuffles it at the end of the next swap, which
    any swap of neighbors starts: reshuffling outside a turn would change the board between two logged moves.
  - **How** (`core/moves.js`). The cubes move to other cells and keep their colors, so the colors in play stay as they
    were. A greedy deal: shuffle the cubes, then fill the cells in Snapshot order, each with the first cube left whose color
    makes no group of N there. Up to `RESHUFFLE_TRIES` (20) deals until one has no match and a move. In tests it needed 1.1
    deals on average and never failed, under every swap mode, match size and color count. Plain shuffles do not work: under
    Match 3+ with 5 colors none of 4,000 random shuffles was free of matches. The cells' fixed order (never the board's
    array order, which differs between live play and a replay) keeps a replay's reshuffle the same as the game's.
  - **What the player sees.** The turn stays in progress: a toast, 🔀 "No moves left! Shuffling the cubes", then after
    `TIMING.shuffle` (700 ms, scaled by Game Speed) the cubes slide to their new cells, and after `TIMING.shuffleSettle`
    (700 ms) the turn ends and its chain score shows. The notice cuts short a toast already on screen, which shows again
    after it (`ShapeToast.queue(…, { now: true })`): as a queued toast it came after the cubes had already moved. Checked by
    eye in Chromium. How to Play's "No game over" section says the cubes reshuffle by themselves.
  - **RNG and replays.** Each deal draws one Fisher-Yates shuffle (74 calls) from the game RNG after the turn's refills, so
    `REPLAY_FORMAT_VERSION` is 3 and format-2 files are refused, as 2.5 decided for old files.
  - **Re-recorded.** The fixtures: 26 of 81 cases change, each from its first reshuffle on. All are Match 5+, or Match 4+
    with 6 or 8 colors and 4-Neighbor or 8-Neighbor swaps; the defaults are unchanged. One (seed 1000, 8 colors, Match 5+, 4-Neighbor) from its initial
    deal. The capture's preference for matching moves found one in 2,583 of 3,240 moves, up from 2,175. `ui-tour.json`
    and `replay-tour.json`: only the replay log's and exported files' `version` (2 → 3) and the refusal's text. Render frames
    and saved data are unchanged.
  - Tests: `tests/unit/moves.test.js` (19: the stuck check against trying every legal swap on the board, swaps across an
    edge, the reshuffle's rules, its bound, cube-order independence, a new game, and the turn flow's notice, timing,
    cancel and replay), headless parity's board check now reshuffling like the turn, and `tests/e2e/stuck-board.spec.js`
    (2: the notice cutting in before the cubes move, then play as recorded; a stuck deal). The test hook gains `isStuck()`.
  - Mutation check, each caught: the swap check reading only one swapped cell (49 unit tests), the reshuffle taking cubes
    in array order (2 unit tests and all 26 changed cases, both parity checks), a new game dealt without the check (3 unit),
    the once-a-turn flag never cleared (2 unit, and 20 cases' turn-flow parity), the interrupted toast dropped (the e2e test).
  - Full e2e run: 150 of 151 passed; `replay-parity` failed (a step read mid-animation, Backlog) and passed alone.
