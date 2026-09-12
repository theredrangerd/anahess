# Backlog

Running list of issues/improvements noticed while using the app. Organized by priority, with
a couple of concrete resolution options sketched for each — pick one when you're ready to
tackle it (not addressed yet — planning only, no fixes made).

Overall guiding goal: emulate Chess.com's analysis functionality/UX.

---

## Open

### Needs fix

#### 1. Stockfish engine throws on cleanup when a game is switched away from mid-analysis
Rapidly selecting a different game while Stockfish is still analyzing the previous one throws
`TypeError: Cannot read properties of null (reading 'removeEventListener')` from
`stockfishEngine.ts`'s cleanup path (console error, not user-visible, but a real unhandled
exception). Found incidentally while testing game-switching for the game-view-navigation fix;
pre-existing, unrelated to that change.
- **Area:** engine analysis (`src/lib/stockfishEngine.ts`)
- **Options:**
  1. **Guard the cleanup path** — null-check the worker reference before calling
     `removeEventListener` in `cleanup`/`rejectAndCleanup`, so a termination that races with a
     pending rejection doesn't throw. Small, targeted fix.

### Backlog / lower priority

#### 2. Stockfish eval score isn't visualized
The engine's evaluation (e.g. +1, -2) is computed but not shown anywhere.
- **Area:** engine analysis / board UI
- **Options:**
  1. **Vertical eval bar** — a Chess.com-style bar next to the board, filled proportionally by
     the (typically sigmoid-scaled) centipawn score, with the numeric score labeled on it. Most
     faithful to the "emulate Chess.com" goal.
  2. **Numeric badge only** — just show the current eval number (e.g. "+1.4") near the move
     list, no bar graphic. Much less UI work, sacrifices the at-a-glance visual read a bar gives.

#### 3. Move-quality feedback messages are too shallow/repetitive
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

#### 4. Overall aesthetic is too bare-bones/minimalist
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
- Commit: `8b41cd3` on `main`. (This was originally implemented in `3e375e3` on
  `anahess-v1-implementation`, but that commit was made *after* PR #1 had already merged that
  branch — nobody opened a follow-up PR, so it sat orphaned and never actually shipped, despite
  this file previously (incorrectly) citing it as done. Re-ported into the current tree-based
  model.)

### Board always shown from White's perspective, even when the player was Black
Board orientation is now derived from which color the searched player was in the selected game
(compares `username` against `black.username`, case-insensitive) and passed through to
`react-chessboard`'s `boardOrientation` prop.
- Commit: `8b41cd3` on `main`. (Same re-port as above — see that entry.)

### Arrow key navigation doesn't work on the board
`ArrowLeft`/`ArrowRight` now step backward/forward through the loaded game's moves via a
`keydown` listener, guarded so it ignores keystrokes while focus is on an editable element
(`src/lib/moveNavigation.ts`).
- Commit: `fbf40a3` on `main`

### Recent games list doesn't show result or date
Each game row now shows a Win/Loss/Draw badge for the searched player, decoded from the
Chess.com API's per-player `result` field (`src/lib/gameResult.ts`); the date was already shown.
- Commit: `fbf40a3` on `main`

### No indication of how a non-checkmate game ended
The game view now shows a human-readable termination line (e.g. "White won by resignation",
"Draw by stalemate"), derived from the same `result` field.
- Commit: `fbf40a3` on `main`

### No variation exploration from a saved game
Went with the real variation-tree option. The board is now interactive (drag-and-drop, auto-
queen promotion); off-mainline moves are recorded as branches in a move tree
(`src/lib/gameTree.ts`) rather than discarded, with the move list rendering nested variations
under the move they branched from. The moment Stockfish finishes analyzing a newly-opened game,
that game (mainline + coaching + any explored variations) is saved to the browser's local
IndexedDB, keyed by the game's Chess.com URL (`src/lib/db.ts`, `src/lib/gamePersistence.ts`);
reopening a previously analyzed game loads instantly from that cache instead of re-running the
engine, and any variations she'd explored are still there. Only the mainline gets engine
eval/coaching in this pass — see
`docs/superpowers/specs/2026-09-12-variation-persistence.md` for the full design and
known v1 limitations (no cross-device sync, no underpromotion, arrowing out of and back into a
variation lands on the mainline instead).
- Plan: `docs/superpowers/plans/2026-09-12-variation-persistence.md`
- Commit: `2eb5090` on `worktree-variation-persistence`
