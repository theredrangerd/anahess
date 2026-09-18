# Backlog

Running list of issues/improvements noticed while using the app. Organized by priority, with
a couple of concrete resolution options sketched for each — pick one when you're ready to
tackle it (not addressed yet — planning only, no fixes made).

Overall guiding goal: emulate Chess.com's analysis functionality/UX.

---

## Open

### Backlog / lower priority

#### 1. No sound effects on moves
Add sound effects to moves (and probably captures/checks/checkmate too) for a better feel,
Chess.com-style.
- **Area:** board UI / feel

#### 2. Some game endings are unclear — the termination reason doesn't always make sense
Reported directly: a few games ended and it wasn't obvious why, even with the termination line
shown under the board (`describeTermination` in `src/lib/gameResult.ts`). Likely cause: `label()`
falls back to the raw Chess.com result code verbatim whenever it isn't one of the handful of
codes in `REASON_LABELS` (that `resigned`/`timeout`/`checkmated`/etc. list isn't exhaustive —
Chess.com has other result codes, e.g. rules-infraction/move-limit outcomes, that aren't mapped),
so the reader would see a cryptic code or "Game result unknown" instead of a real sentence. Needs
someone to actually pull the raw `result` values off the affected games and cross-reference them
against Chess.com's full list of result codes to fill in the gaps.
- **Area:** game view / data layer (`src/lib/gameResult.ts`'s `REASON_LABELS`/`describeTermination`)

### Ideas (not sized/scoped yet)

#### A browser extension that opens a just-played game straight from chess.com
Idea for later: a browser extension the user could trigger right after finishing a game on
chess.com, which opens this app and jumps straight into viewing/analyzing that game — no manual
"search username, find the game in the list" step. Not scoped yet (how it identifies "the game
just played," whether it's a content-script button injected into chess.com's own page, a
right-click/toolbar action, how it hands the game off to this app — new tab with a URL param?
- deliberately left open until picked up.
- **Area:** new feature / browser extension

---

## In Progress

_(none yet)_

## Done

### Eval bar now shows a value for the game's starting position
`fenAtPly` (and so `analyzeGame`'s batch results) only ever covered post-move positions, so the
root node — before White's first move — never got an eval during the initial batch analysis. One
extra on-demand `evaluateFen(STARTING_FEN, depth)` call after the batch finishes fills it in and
attaches it to the root, same as every other node.
- **Area:** engine analysis (`src/App.tsx`)

### Accuracy figures in the game list are now labeled and stand out
Added a "%" suffix and an `aria-label` ("Accuracy: 94.3%" / "Accuracy: not yet analyzed") so a
screen reader announces the figure with context instead of a bare number. Visually, an analyzed
accuracy now renders bold in the app's accent color instead of blending into the same muted gray
as secondary metadata; the unanalyzed "—" placeholder keeps the old quiet muted styling, since
that state isn't a figure worth calling out.
- **Area:** visual design / accessibility (`src/App.css`, `src/components/GameList.tsx`)

### Country flag lookup no longer caches a network failure as "no country on file"
`getCountryFlag` now only caches a `null` result for a genuine miss — a 404 (no such profile) or
a successful response with no country field — not a thrown fetch error or another non-ok status
(5xx, rate limiting). Those are left uncached so a later page load retries instead of the flag
staying permanently blank for the rest of the session. Covered by two new regression tests
(network failure and non-404 error status both retry on a later call).
- **Area:** data layer (`src/lib/countryLookup.ts`)

### Best-move/Hint buttons cleaned up to match the app's aesthetic
Was part of the broader "buttons need a visual pass" item; the rest of the buttons (move
controls, back, username form) are considered fine as-is, so this narrowed to just these two.
They previously borrowed the coaching-tag palette (green border/fill for Best move, mustard for
Hint) and a colorful 💡 emoji, which stood out from the rest of the app's quiet cream/coral look.
Best move is now the primary action — a solid `--color-accent` fill, matching the app's one
accent color — and Hint is secondary, using the same quiet outline style as the back/move-control
buttons (lights up to the accent on hover). The lightbulb emoji was swapped for a plain hollow
☆ paired with the filled ★ on Best move, so both icons inherit the button's text color instead of
injecting their own.
- **Area:** visual design / buttons (`src/App.css`, `src/App.tsx`)

### Game list redesigned to mirror Chess.com's richer game-history layout
Each game is now a two-row card (White's row above Black's) instead of a single flat line: a
shared time-control icon+label, per-seat flag/rating/color/outcome, an approximate accuracy
figure (once that game has actually been analyzed — "—" otherwise, no eager/bulk analysis of
the whole list), the move count, the date in natural language (e.g. "Aug 21, 2026"), an explicit
Review button, and a persisted favorite toggle with a "Favorites only" filter. Country flags are
fetched per player from Chess.com's profile API (not included in the game-list API itself) and
cached forever in a new IndexedDB `countries` store; favorites live in a new `favorites` store.
Accuracy uses a widely-used public approximation of Chess.com's own (undisclosed) algorithm,
based on average centipawn loss — not an exact match. Styled with the app's existing
cream/coral/serif tokens throughout, not Chess.com's own dark table look. (One CSS Grid
auto-placement bug — the wide player-info column landing last instead of second — was caught
during manual verification and fixed: `.game-card-players` needed an explicit `grid-column`/
`grid-row` like its siblings, since Grid places row-definite items as a group before
fully-automatic ones.)
- Plan: `docs/superpowers/plans/2026-09-14-game-list-redesign.md`
- **Area:** game list UI / data layer (`src/components/GameList.tsx`, `src/lib/timeControl.ts`,
  `src/lib/accuracy.ts`, `src/lib/countryLookup.ts`, `src/lib/favorites.ts`, `src/lib/db.ts`,
  `src/lib/gamePersistence.ts`, `src/lib/gameParser.ts`, `src/lib/gameResult.ts`, `src/App.tsx`)

### Eval bar color scheme didn't pop enough
Kept it within the warm palette rather than going stark black/white, but pushed contrast up:
the fill/track now use dedicated `--eval-bar-white`/`--eval-bar-black` tokens (crisp cream vs.
deep walnut) held constant across light/dark theme, like the board squares already are, instead
of the muted `--color-border`/`--color-accent-contrast` theme tokens it shared with everything
else. The score label is now a solid accent-colored pill sitting right at the fill boundary
instead of small muted text above it.
- **Area:** visual design (`src/index.css`, `src/App.css`)

### "Engine analysis is broken — eval bar doesn't work" (false alarm)
Reproduced the full flow (fresh game, watch analysis run to completion) in both `npm run dev`
and a production build (`npm run build` + `npm run preview`); the engine, analysis progress, and
eval bar all worked correctly both times, no console errors. Turned out the local dev server
just wasn't running when the app was opened. No code change — see the real (minor) finding this
surfaced above, in Backlog.
- **Area:** engine analysis (investigation only)

### Overall aesthetic was too bare-bones/minimalist
Went with a "cute and simple" chess-club identity, distinct from Chess.com's own look rather
than mirroring it — warm cream/charcoal neutrals (light + dark, following
`prefers-color-scheme`, no manual toggle) with a soft coral pastel accent, Lora serif for
headings/summary text paired with the existing system sans for UI/body text. All color moved
into CSS custom-property tokens in `index.css` (`--color-*`) instead of the hardcoded hex
scattered through `App.css`. The board itself is recolored to cream/walnut squares via
`react-chessboard`'s `customLightSquareStyle`/`customDarkSquareStyle` props (kept constant
across light/dark, like a physical set); the best-move highlight now uses the accent color.
Previously-unstyled panels (coaching panel, username form, empty/error states) got card
treatment to match. Tag and outcome-badge colors got theme-aware variants tuned for contrast
in both modes.
- **Area:** visual design (`src/index.css`, `src/App.css`, `src/components/Board.tsx`, `index.html`)

### Variation move list double-indented lines you were actively playing out
Root cause: `renderLine`'s "same line continuing, or a new branch?" check was `node.isMainline`,
true only for the actual game mainline — every variation move is `isMainline: false`, so once
inside a variation every subsequent move looked like a fresh branch off the last, nesting deeper
each time. Fixed by switching to the same rule `moveNavigation.ts` already used: a node's
first-ever child (`childIds[0]`) is "this line continuing" regardless of mainline/variation
status; any later sibling is a real branch.
- **Area:** move list UI / variation tree (`src/components/MoveList.tsx`)

### Hypothetical/variation moves didn't get Stockfish analysis
Went with the "analyze as you go" option. The Stockfish engine instance for an open game is no
longer torn down right after its initial batch analysis — it now stays alive for as long as that
game is open, so `evaluateFen` can be called on demand. The moment a move is played (mainline
replay or a brand-new variation move), its resulting position is evaluated and both an eval and a
coaching tag/explanation are attached to the new node, reusing the same per-move tagging logic as
the batch pass (`coachGame`'s per-move body was extracted into a standalone `coachMove` for this).
Eval bar, move-quality tag, and coaching explanation now all populate live while exploring a line,
not just on the actual game's mainline.
- **Area:** engine analysis / variation tree (`src/lib/stockfishEngine.ts`, `src/lib/coachingEngine.ts`, `src/App.tsx`)

### No "reveal best move" / hint controls
Added a green ★ "Best move" button and a yellow 💡 "Hint" button under the board — same action
under different framing, per the design. Both read the current node's `eval.bestMove` (now
populated for hypothetical lines too, via the analyze-as-you-go work above), falling back to an
on-demand `evaluateFen` call for a position the background analysis hasn't reached yet. The best
move is played as a new node (exactly like a manually played move — same tree, same
analyze-as-you-go treatment) and the piece that plays it is highlighted on the board via a new
`Board` `highlightSquare` prop. Available on the mainline and inside any explored variation alike.
- **Area:** engine analysis / board UI (`src/components/Board.tsx`, `src/lib/chessMove.ts`, `src/App.tsx`)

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
