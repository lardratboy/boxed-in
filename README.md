# Boxed In

A 3D match game played on three walls that meet at a corner. Swap neighboring cubes, including
across the edges where the walls meet, to make groups of one color and set off chains.

**Play it at https://lardratboy.github.io/boxed-in/** on a desktop browser or a tablet. Phones work too,
best held upright. The site is updated once a day from `main`.

## How to play

- **Swap.** Click or tap a cube to select it, then click a neighbor to swap the two. Click it again to let go.
  The edges where the walls meet join them: a cube on the edge of one wall is next to the cube across the edge.
- **Match.** When 4 or more cubes of one color touch side by side, on one wall or across an edge, they clear.
  New cubes slide in from the far edge.
- **Chains.** If the cubes that slide in make new matches, those clear too. A turn scores every cube it cleared
  times the number of rounds in its chain.
- **Bonuses.** Smart Move (both swapped cubes in the match, +50), Line Clear (a whole row or column, +200 each),
  Triple Threat (one round touches all three walls, +250), Boxed In (the three corner cubes clear together, +500)
  and Panel Clear (a whole wall, +1000).
- **No game over.** Play as long as you like. If no swap can make a match, the cubes reshuffle by themselves.
  Your score adds up from game to game and raises your level, which unlocks
  color palettes, cube styles and starfields (⭐ Level & Rewards in the menu). Your best move, longest combo and most
  cubes cleared in one move are personal records, and beating one is celebrated.
- **Collection.** Every match is collected by its shape, including shapes folded over an edge or wrapped around the
  corner, with the colors, turns and walls you have found it in. There is always another shape to find (📖 Collection).

The game explains all of this on your first visit, and again from **How to Play** in the menu.

**Settings** (☰): swap with 4 or 8 neighbors or any cube, match 3, 4 or 5, play with 5 to 8 colors, letters or
numbers on the cubes, sounds, game speed and effects. **Reduce Motion** follows your system's setting, and the Colors
panel has a **colorblind-safe** palette.

**Keys:** `Esc` closes the panel on top. `R` replays your last moves (`←` `→` step, `Home` `End` jump, `Space` plays them, `Esc` leaves). The replay
bar can also export your moves to a file and import one, and **Play From Here** picks the game up at any move.

Progress is saved in your browser only. **Reset Progress…** at the bottom of the Collection clears it.

## Versions

- **1.0**: this game. It adds endless play with levels and rewards, personal records, the open-ended shape Collection,
  the how-to-play screen, Reduce Motion, a colorblind-safe palette and layouts for tablets. Progress saved by 0.9 keeps
  loading. Replay files exported by 0.9 do not import, because 1.0 refills the board differently.
  Since 1.0 a board with no move left reshuffles itself, so replay files exported by 1.0 before that do not import either.
- **0.9**: the original prototype, kept unchanged in `original/boxed-in.html`. Open it in a browser to play it.

## Development

The game is vanilla JavaScript (ES modules) and three.js, built with Vite.

```sh
npm install
npx playwright install chromium   # once per machine, for the e2e tests
npm run dev                       # the game at http://localhost:5173/, the 0.9 prototype at /original/boxed-in.html
npm test                          # unit tests and headless parity (Vitest, a few seconds)
npm run test:e2e                  # browser tests (Playwright, several minutes)
npm run build                     # production build in dist/, for https://lardratboy.github.io/boxed-in/
```

- `src/`: the game. `core/` holds the rules as pure code, `game/` the turn flow, and `render/`, `audio/`, `ui/` and
  `persistence/` react to its events.
- `tests/`: unit tests, Playwright tests, and recordings of the game that the tests compare against.
- `docs/ROADMAP.md`: the plan, the backlog and the decision log.
- `CLAUDE.md`: how the work is done, the architecture and the testing rules.

Found a bug or have an idea? Open an issue at https://github.com/lardratboy/boxed-in/issues.
