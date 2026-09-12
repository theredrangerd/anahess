# Backlog

Running list of issues/improvements noticed while using the app. Organized by priority, with
a couple of concrete resolution options sketched for each — pick one when you're ready to
tackle it (not addressed yet — planning only, no fixes made).

Overall guiding goal: emulate Chess.com's analysis functionality/UX.

---

## Open

### Needs fix

#### 1. Arrow key navigation doesn't work on the board
Want to move forward/backward through a game's moves using the arrow keys, like Chess.com.
- **Area:** board / game viewer
- **Options:**
  1. **Global keydown listener** — attach a `keydown` handler (scoped to the game-viewer, or
     guarded against firing while a text input is focused) mapping `ArrowLeft`/`ArrowRight` to
     the existing prev/next-move functions. Small, self-contained change since move
     navigation logic already exists for the buttons.

#### 2. No variation exploration from a saved game
Want to jump to any position within a saved game and move pieces freely from there, mirroring
Chess.com's analysis board.
- **Area:** board / game viewer
- **Options:**
  1. **Ephemeral sandbox mode** — from any move in the main line, "unlock" the board for free
     play from that position. Moves made this way aren't saved anywhere; navigating away or
     re-clicking a mainline move discards them. Much simpler to build, no data model changes.
  2. **Real variation tree** — moves played off the mainline are recorded as a branch (a tree
     of moves rather than a flat list), so variations persist and are explorable/switchable
     like a real analysis board. Matches Chess.com more closely but is a meaningfully bigger
     change (move-tree data structure, branch UI, persistence).

#### 3. Recent games list doesn't show result or date
After searching a player, each game in the list should show win/loss and the date played.
- **Area:** game list UI
- **Options:**
  1. **Surface existing API fields** — the Chess.com API response for a player's games already
     includes result and end-time data per `context.md`; just pull those fields through and
     render a badge/date string per list row. No new data source needed.

#### 4. No indication of how a non-checkmate game ended (resignation, draw, etc.)
A game ended in a non-checkmate position with no displayed reason.
- **Area:** game viewer / game metadata
- **Options:**
  1. **Surface existing termination field** — Chess.com's API includes a termination/result
     reason (resignation, agreement, timeout, etc.) alongside each game; display it next to the
     result once the game ends. Same shape of fix as #3 — the data likely already exists, it
     just isn't shown yet.

### Backlog / lower priority

#### 5. Stockfish eval score isn't visualized
The engine's evaluation (e.g. +1, -2) is computed but not shown anywhere.
- **Area:** engine analysis / board UI
- **Options:**
  1. **Vertical eval bar** — a Chess.com-style bar next to the board, filled proportionally by
     the (typically sigmoid-scaled) centipawn score, with the numeric score labeled on it. Most
     faithful to the "emulate Chess.com" goal.
  2. **Numeric badge only** — just show the current eval number (e.g. "+1.4") near the move
     list, no bar graphic. Much less UI work, sacrifices the at-a-glance visual read a bar gives.

#### 6. Move-quality feedback messages are too shallow/repetitive
Feedback like "Congrats, that was the best move the engine found" repeats for many moves with
little variation.
- **Area:** coaching feedback / engine commentary
- **Options:**
  1. **Threshold-based classification + varied phrasing** — classify each move by eval delta
     into tiers (best/excellent/good/inaccuracy/mistake/blunder, à la Chess.com) and pick from a
     larger pool of phrasings per tier, optionally referencing the actual eval swing or how
     close it was to the top engine choice. Deterministic, no new dependencies.
  2. **LLM-generated commentary** — send the position/move/eval context to a language model to
     generate freeform coaching text per move. More natural variety, but adds latency, cost,
     and a new dependency for what's otherwise a client-side/offline tool — likely overkill
     here.

#### 7. Overall aesthetic is too bare-bones/minimalist
Intentionally minimal for now; revisit with a real visual design pass later. Not urgent, and
not really a "pick an option" fix — just flagged for a future design session.
- **Area:** visual design

---

## In Progress

_(none yet)_

## Done

### Selected game doesn't scroll into view / appears hidden below the game list
Selecting a game now switches into a dedicated game view (search form/list step aside) instead
of rendering below the full game list. Added a "← Back to games" button, and wired game
selection into browser history (`pushState`/`popstate`) so the browser's native Back/Forward
buttons also navigate between the list and the game view.
- Commit: `3e375e3` on `anahess-v1-implementation`

### Board always shown from White's perspective, even when the player was Black
Board orientation is now derived from which color the searched player was in the selected game
(compares `username` against `black.username`, case-insensitive) and passed through to
`react-chessboard`'s `boardOrientation` prop.
- Commit: `3e375e3` on `anahess-v1-implementation`
