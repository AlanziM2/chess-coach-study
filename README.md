# Chess Coach: a Stockfish study companion for chess.com

A Chrome, Edge and Firefox extension for studying against bots. It records your chess.com games, reviews them with Stockfish 18,
and turns them into practice: which mistakes you make most, where you leave your opening
book, how to answer the moves opponents play against you, and drills for both.

## Build

```
python tools/build.py
```

This writes `dist/chrome/`, `dist/firefox/` and a zip of each. Both use the same code; only the
manifest and the small background script differ.

## Install in Firefox (128 or newer)

**Quick try (removed when Firefox restarts):**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick `dist/firefox/manifest.json`.
3. Click the knight button in the toolbar to open the Chess Coach sidebar
   (or View → Sidebar → Chess Coach).
4. If the sidebar says it can't see chess.com, click **Allow on chess.com** and reload the chess.com tab.
   You can also allow it in `about:addons` → Chess Coach → Permissions.

**Keep it installed:** release Firefox only installs signed add-ons. Either
- upload `dist/chess-coach-firefox.zip` to [addons.mozilla.org](https://addons.mozilla.org/developers/)
  as **On your own (unlisted)**. Mozilla signs it automatically, usually within minutes, and you
  install the signed `.xpi` it gives you, or
- use Firefox Developer Edition or Nightly, set `xpinstall.signatures.required` to `false` in
  `about:config`, then install the zip from `about:addons` → gear → *Install Add-on From File*.

## Install in Chrome or Edge (developer mode)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick `dist/chrome` (or this `extension` folder directly).
4. Pin **Chess Coach** and click it on any chess.com tab to open the side panel.

## Where the engine runs

| Page on chess.com | Engine + arrows | Moves recorded |
|---|---|---|
| Analysis board (`/analysis`) | yes | no |
| Games vs bots (`/play/computer`, `/game/computer/…`) | yes | yes |
| Finished games (result shown) | yes | yes |
| Live or daily game vs a person, still in progress | no | yes |
| Puzzles, lessons | no | no |

Games against people are locked: no engine, arrows or hints, and the review queue pauses, until
chess.com shows a final result (1-0, 0-1 or 1/2-1/2). Using an engine during a game against a person
breaks chess.com's fair play rules. The games are still recorded, and the Games tab reviews them once
they are over.

## Tabs

- **Live**: the **Coach** switch is off by default (<kbd>Alt</kbd>+<kbd>B</kbd> on chess.com flips it).
  When it's off, nothing is shown and your games are still saved. *Show me the best move* gives a
  single hint. When it's on, pick what you want to see: *Best move*, *Who's winning*,
  *Top lines*, *Move grades*, *Opening*. Moves are written in plain words ("knight to f3").
- **Games**: every recorded game, reviewed by Stockfish when it ends. Each move gets a grade:
  Brilliant (a sound sacrifice), Great (the only good move), Best, Good, Okay, Book,
  Inaccuracy, Mistake, Blunder. A coach box explains the move in plain English and shows
  the better move as a green arrow.
- **Mistakes**: your top 3 problems, mistakes you repeated, and recent mistakes as small
  board pictures (red arrow = your move, green = better). Every one has a *Practise* button.
- **Openings**: picture cards of beginner-friendly openings for White or Black. Click one to
  watch it play move by move with a plain-English note on each step, then *Practise it*.
  Also shows the openings from your games and *When they play…* cards with the best answer.
- **Train**: *Fix my mistakes* (find the better move; Stockfish checks other tries) and
  *Openings* (play a lesson's moves; *Free play* lets the opponent pick any book move).

## Notes

- The side panel (the sidebar in Firefox) has to be open for games to be reviewed. Games recorded while it was
  closed are reviewed the next time you open it.
- Review depth: Settings → *Game review time per move* (600 ms default, about 20 s per game).
- Everything is stored locally in the extension's storage. Nothing is sent anywhere.
- chess.com changes its page structure from time to time. The page reader is in
  `content/reader.js` (`readMoves`, `readPieces`, `readResult`).

## Files

```
manifest.json          Chrome MV3 manifest
manifest.firefox.json  Firefox MV3 manifest (sidebar_action, gecko id)
background.js          Chrome: opens the side panel from the toolbar button
background.firefox.js  Firefox: toggles the sidebar from the toolbar button
tools/build.py         builds dist/chrome and dist/firefox (+ zips)
content/reader.js      reads chess.com, records games, draws arrows, enforces the lock
sidepanel/             the panel UI (app.js, board.js, pieces.js, app.css)
lib/chess.js           move generation, FEN, SAN/UCI (perft-tested)
lib/openings.js        opening book and transposition-aware lookup
lib/analysis.js        move grading, mistake themes, library statistics
lib/engine.js          Stockfish UCI wrapper (Web Worker)
engine/                Stockfish 18 lite, single-threaded WASM (GPLv3, see STOCKFISH-LICENSE.txt)
tests/                 node --test tests/
dev/                   run the panel in a normal browser tab with a fake chrome API
```

## Development

```
node --test tests/
python -m http.server 8765        # then open http://localhost:8765/dev/panel.html
```

In the dev page console: `__seed()` adds sample games, `__emit(['e4','e5','Nf3'])` fakes a
chess.com board state, and `__cc` is the panel state.

Stockfish.js is by Nathan Rugg and Chess.com, based on Stockfish (GPLv3).

## License

GPLv3 (see `LICENSE`), because the extension ships Stockfish.
