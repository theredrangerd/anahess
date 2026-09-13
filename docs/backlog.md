# Backlog

Running list of issues/improvements noticed while using the app. Organized by priority, with
a couple of concrete resolution options sketched for each — pick one when you're ready to
tackle it (not addressed yet — planning only, no fixes made).

Overall guiding goal: emulate Chess.com's analysis functionality/UX.

---

## Open

### Backlog / lower priority

#### 1. Variation move list double-indents lines you're actively playing out
When exploring a hypothetical line, the first off-mainline move correctly nests one level in the
move list — but every move played directly after that (continuing that very same line) nests yet
another level, as if each one were a brand-new branch off the last.
- **Area:** move list UI / variation tree (`src/components/MoveList.tsx`, `src/lib/gameTree.ts`)
- **Likely root cause:** `renderLine`'s "same line continuing, or a new branch?" check is
  `node.isMainline`, which is only ever `true` for the actual game mainline — every move played
  inside a variation is `isMainline: false` (see `addMove` in `gameTree.ts`). So once already
  inside a variation, `renderLine` has no way left to tell "just the next move in this line"
  apart from "an actual branch point," and nests deeper on every single move. Keyboard/
  `MoveControls` navigation already solves the equivalent problem correctly by always treating a
  node's first child (`childIds[0]`) as "the same line continuing" and any *other* children as
  the real branches (see `lastDescendant`/`nextNodeForKey` in `moveNavigation.ts`); `renderLine`
  should likely use that same rule instead of `isMainline`.

#### 2. Hypothetical/variation moves don't get Stockfish analysis
Only the mainline of a saved game is evaluated/coached today (a known v1 limitation carried over
from the variation-persistence work) — moves played out in an explored line have no eval bar
reading, no move-quality tag, and no coaching explanation. This also blocks a real "best
move"/hint feature (#3 below) from working inside an explored line, since there's no engine
`bestMove` computed for those positions yet.
- **Area:** engine analysis / variation tree (`src/lib/gameTree.ts`, `src/lib/stockfishEngine.ts`, `src/App.tsx`)
- **Options:**
  1. **Analyze as you go** — the moment a variation move is played, evaluate just that one FEN
     (a single `evaluateFen` call, not a full `analyzeGame` batch) and attach the result to the
     new node. Keeps the eval bar/coaching "live" while exploring, at the cost of a short engine
     round-trip after each move.
  2. **Analyze on demand** — don't evaluate proactively; only run the engine on a variation
     position when something actually needs it (e.g. opening the eval bar's tooltip, or pressing
     Best Move/Hint from #3). Less engine work overall, but the eval bar/coaching panel would
     show "not yet analyzed" while browsing a variation instead of a real reading.

#### 3. No "reveal best move" / hint controls
Chess.com-style helpers for seeing what the engine would have played from the current position.
- **Area:** engine analysis / board UI, move controls
- **Feature request:**
  - **Best move button** — green star icon. Pressed: opens a new hypothetical line with the
    engine's best move for the current position added as the next move, and highlights the piece
    on the board that makes that move.
  - **Hint button** — yellow lightbulb icon. Pressed: same underlying behavior (opens the line
    with the best move added, highlights the piece that plays it) — the two buttons are the same
    action under different framing/icon (a stronger "just show me" vs. a softer "give me a hint").
- **Depends on:** #2, for this to work inside an already-explored variation rather than only on
  the mainline (which already has a `bestMove` computed per position today).

#### 4. Overall aesthetic is too bare-bones/minimalist
Intentionally minimal for now; revisit with a real visual design pass later. Not urgent, and
not really a "pick an option" fix — just flagged for a future design session.
- **Area:** visual design

#### 5. No sound effects on moves
Add sound effects to moves (and probably captures/checks/checkmate too) for a better feel,
Chess.com-style.
- **Area:** board UI / feel

---

## In Progress

_(none yet)_

## Done

### No jump-to-start/end navigation, and no on-screen move controls
Went with both solutions. ArrowUp/ArrowDown now jump to the root/end of the current line
(`lastDescendant()` follows `childIds[0]` from wherever the cursor is, so it stays on a
variation rather than snapping back to the mainline). A new `MoveControls` row under the board
adds ⏮/◀/▶/⏭ jump/step buttons plus a ▶ Play / ⏸ Pause toggle that auto-advances through the
current line on an 800ms interval, stopping itself at the end of the line or when paused.
- Commit: `88f585e` on `fix/stockfish-cleanup-race`
- **Area:** game view / move navigation (`src/lib/moveNavigation.ts`, `src/components/MoveControls.tsx`)

### Stockfish eval score isn't visualized
Went with the vertical eval bar option. Chess.com-style bar next to the board, filled bottom-up
with White's share of the position via a tanh-scaled centipawn score (50% = dead equal;
compresses large advantages like Chess.com's bar does), labeled with the numeric score (e.g.
"+1.4") or forced-mate distance ("M3") at the fill boundary. Always White-at-bottom regardless
of board orientation, matching `evalCp`/`mate`'s own White-relative convention; renders neutral
(50/50, no label) for nodes without an eval yet, since only the mainline is analyzed today.
- Commit: `2a7e21c` on `fix/stockfish-cleanup-race`
- **Area:** engine analysis / board UI (`src/lib/evalBar.ts`, `src/components/EvalBar.tsx`)

### No label identifying which game is currently open
The game view now shows a header line above the board with the opponent's name, which color she
played, the game's date, and an outcome badge — built entirely from data already fetched for the
list (`playerColor`/`opponentUsername` added to `src/lib/gameResult.ts`; `App.tsx`'s existing
`boardOrientation` calculation now reuses `playerColor` too instead of duplicating the comparison).
- Commit: `7fe195c` on `fix/stockfish-cleanup-race`
- **Area:** game view UI (`src/App.tsx`, `src/lib/gameResult.ts`)

### Player Elo/ratings aren't shown on the game list
Each game row in the list now shows both players' ratings next to their names (e.g.
"alice (1200) vs bob (1150)"), sourced from the Chess.com API's existing `white.rating`/
`black.rating` fields; the parenthetical is simply omitted if a rating is missing.
- Commit: `0cebae9` on `fix/stockfish-cleanup-race`
- **Area:** game list UI (`src/components/GameList.tsx`, `src/types.ts`)

### Move-quality feedback messages are too shallow/repetitive
Went with the threshold-based option. Each tag (best/good/inaccuracy/mistake/blunder) now has a
small pool of phrasings, cycled deterministically by ply so repeated moves don't read identically.
Inaccuracy/mistake/blunder explanations now also state the approximate pawns lost, computed from
the actual eval swing — except missed-mate blunders, which describe the forced mate distance
instead, since the raw centipawn swing there can be near-zero and misleading.
- Commit: `0e1de54` on `fix/stockfish-cleanup-race`
- **Area:** coaching feedback (`src/lib/coachingEngine.ts`)

### Stockfish engine throws on cleanup when a game is switched away from mid-analysis
Root cause: `send()`'s `cleanup()` closure read the mutable `this.worker` field instead of the
specific worker instance its listener was attached to. Switching games mid-analysis calls
`terminate()`, which nulls `this.worker` while a `send()` is still pending; when that pending
call's timeout later fired, `cleanup()` dereferenced `null`. Fixed by capturing the worker in a
local `const` inside `send()` and using that reference throughout, so cleanup no longer depends
on the mutable field's value at fire time. Covered by a new regression test using a fake
`Worker` and fake timers that reproduces the race.
- Commit: `ecb7e04` on `main`
- **Area:** engine analysis (`src/lib/stockfishEngine.ts`)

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
