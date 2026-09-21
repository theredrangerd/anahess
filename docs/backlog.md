# Backlog

Running list of issues/improvements noticed while using the app. Organized by priority, with
a couple of concrete resolution options sketched for each — pick one when you're ready to
tackle it (not addressed yet — planning only, no fixes made).

Overall guiding goal: emulate Chess.com's analysis functionality/UX.

---

## Open

### Ideas (not sized/scoped yet)

#### Show the actual opening name, not just "book move"
Right now the app tags the first `BOOK_PLY_COUNT` (8) plies as `'book'` with zero context
(`coachingEngine.ts`) — no opening name is parsed or displayed anywhere (confirmed: no ECO/opening
field exists in `types.ts` or anywhere in the fetch/parse pipeline). Wants the actual opening name
(e.g. "Italian Game", "Caro-Kann Defense") surfaced somewhere near the book moves. Two ways to get
the name:
- Chess.com's game API response includes a `pgn` field whose headers often have an `[ECO "..."]`
  code and sometimes `[ECOUrl "..."]` (which embeds a human-readable slug) — cheapest option if
  present consistently, just needs PGN header parsing.
- Otherwise, bundle a local ECO-code → opening-name lookup table (e.g. from the public `chess-openings`
  TSV dataset) and classify from the position/move-sequence reached after book-move plies.
- Display: likely a small label near the top of the move list or above the board once book moves
  are detected, rather than per-move.

#### Show best-move and brilliant-move counts alongside blunders/mistakes/inaccuracies
`buildGameSummary()` in `coachingEngine.ts` currently counts and surfaces only `blunders`,
`mistakes`, and `inaccuracies` in `summaryText`. Wants counts for `best` (and once the tier-
expansion item above lands, `excellent`/`brilliant`) added the same way — filter `coachedMoves`
by tag, add to the returned summary object, and fold into `summaryText`. Small/isolated change,
doesn't depend on the other items landing first (works with the current tag set, just extend
when new tags exist too).

#### Brainstorm later: analytics / Elo-style rating display on the page
Open-ended, explicitly deferred — workshop the approach later rather than scoping now. Rough
shape discussed: some kind of aggregate rating or performance indicator (accuracy trend over
games, an Elo-like number, or some other visual summary) shown somewhere on the page, distinct
from Chess.com's own rating. No decisions yet on: what metric, computed from how much history,
where it lives in the UI, or whether it's per-game or trending across games. Revisit once the
badge/tier and opening-name items above are settled.

#### Puzzles feature
Big/unscoped — user request after seeing the analysis flow. Rough idea: tactics puzzles
(find-the-best-move drills), likely sourced from positions pulled out of the player's own analyzed
games (a real blunder/missed-tactic moment becomes "what should have been played here?") rather
than a generic external puzzle set, since that's the app's differentiator vs. Chess.com/Lichess's
own puzzle trainers. Open questions to work out when picked up: where candidate positions come
from (blunder/mistake-tagged moves already exist via `coachingEngine.ts`'s tags — could seed from
those), how "solved" is judged (exact best-move match vs. any move within some eval tolerance),
whether there's a queue/streak/rating for puzzles specifically (separate from game accuracy), and
where this lives in the UI (new top-level view vs. a panel off a game). Needs its own design pass
before scoping into concrete tasks.

#### Coaching feature (beyond per-move tags/explanations)
Big/unscoped — user request, distinct from the existing per-move `coachingEngine.ts`
tags/explanations which already ship. Rough idea: something more like an active coach — e.g.
higher-level per-game or cross-game feedback ("you keep dropping pieces to forks in the
middlegame", opening-specific weaknesses, recurring mistake patterns) rather than just a per-move
label. Open questions: whether this is rule-based (pattern-match recurring mistake types across a
player's analyzed games, using data already in IndexedDB via `gamePersistence.ts`) or LLM-based
(feed a game's moves/tags to a language model for a narrative summary — cost/latency/API-key
considerations), and where it surfaces (end-of-game summary panel vs. a separate
trends/dashboard view, possibly overlapping with the already-deferred Elo/analytics idea above).
Needs its own design pass before scoping into concrete tasks.

#### Lichess support alongside Chess.com (type in a Lichess username too)
Idea for later: let the search accept a Lichess username and fetch/analyze that player's games
the same way, instead of only Chess.com. Scoped out at a high level already — looked doable
without touching the engine/board/analysis pipeline, since everything past game-fetching works
off parsed PGN, not the platform:
- New `lichessApi.ts` fetcher hitting Lichess's public game-export endpoint
  (`GET https://lichess.org/api/games/user/{username}`, no auth needed), mirroring
  `src/lib/chesscomApi.ts`.
- Either rename the `ChesscomGame` type to a neutral shared `Game` type, or add an adapter that
  maps a Lichess API response into that same shape, since `ChesscomGame` is imported directly by
  `GameList.tsx`, `App.tsx`, and `gameResult.ts`.
- `src/lib/gameResult.ts`'s `outcomeForPlayer`/`describeTermination` are keyed off Chess.com's
  per-player result codes (`"checkmated"`, `"resigned"`, `"timeout"`, `"abandoned"`,
  `"repetition"`, etc.); Lichess instead gives a `status` field (`"mate"`, `"resign"`,
  `"outoftime"`, `"draw"`, ...) plus a separate winner field, so this needs a Lichess branch or a
  normalization step in the adapter.
- `src/lib/timeControl.ts` parses Chess.com's `"600+5"`-style string; Lichess gives structured
  `clock: {initial, increment}` plus a `speed` field instead, needing either a second parser or
  normalization at fetch time.
- `UsernameForm.tsx` needs a source toggle (Chess.com/Lichess); `App.tsx` picks which fetch
  function to call based on it.
- No changes expected to the engine, board, eval bar, or accuracy code — they only ever see PGN.
- deliberately left open until picked up.
- **Area:** new feature / data layer (`src/lib/chesscomApi.ts`, `src/lib/gameResult.ts`,
  `src/lib/timeControl.ts`, `src/components/UsernameForm.tsx`, `src/App.tsx`, `src/types.ts`)

---

## In Progress

_(none yet)_

## Done

### More move-quality tiers (excellent, brilliant) + color the destination square by quality
Extended `MoveTag` (`src/types.ts`) with `excellent` and `brilliant`. `tagForLoss()`
(`src/lib/coachingEngine.ts`) now splits the old `good` bucket into `good` (20-49cp loss) and
`excellent` (<20cp loss, not the literal engine pick), and tags a move `brilliant` instead of
`best`/`excellent` when it also sacrifices material and the sac holds. Sacrifice detection is a
new `isMaterialSacrifice()` (`src/lib/material.ts`, standard piece values from a FEN's board
field) comparing the mover's material right before their move to two plies later (after the
actual next move played in the game, standing in for "the opponent's reply") — a queen sac's
material deficit only shows up once the recapture is on the board, not at the sac move itself.
`coachMove`/`coachGame` gained optional `fenBefore`/`fenAfterReply` (`coachGame` threads
`parsed.fenAtPly` through automatically); omitting them just means a move is never tagged
`brilliant`, everything else still works, which is what happens for on-the-fly variation-move
coaching (no "reply" exists yet for a move that was just played into a hypothetical line).

Also colored the destination square by move quality (`Board.tsx`'s new `BADGE_SQUARE_COLORS`,
merged into `customSquareStyles` alongside the existing badge-icon `backgroundImage`), not just
the badge icon — mirrors Chess.com. Checkmate's red still wins if it coincides with a badge
square (reordered so `checkmateSquare` styling applies last).

New badge icons for `excellent` (green thumbs-up) and `brilliant` (teal "!!") in
`public/badges/excellent.png`/`brilliant.png` — same Chess.com badge art basis as the other six.
- **Area:** move tagging (`src/lib/coachingEngine.ts`, new `src/lib/material.ts`), board
  (`src/components/Board.tsx`), theming (`src/index.css`, `src/App.css`,
  `src/components/MoveList.tsx`)

### Brilliant now also requires the sacrifice to not be forced (a real alternative existed)
A sacrifice alone wasn't a high enough bar — a move that's technically the engine's only good
option isn't "brilliant" the way a sac chosen from among several decent moves is. Added
`hadComparableAlternative()` (`coachingEngine.ts`): a move is only `brilliant` now if it's a
sacrifice (as before) AND the position before it had a real second-best option — either a forced
mate was already on the board (`prevEval.mate` set; finding the precise winning sac in a mating
attack IS the brilliancy case) or the engine's second-best line was close enough to the best one.
Getting the second-best line required teaching the engine layer about it: `StockfishEngine` now
sends `setoption name MultiPV value 2` once at startup so every search reports its top *two*
lines, not just one; `parseUciLines` (`stockfishEngine.ts`) parses the `multipv 2` line's cp score
separately, and `EvalResult` gained `secondBestEvalCp` (White-perspective, same as `evalCp`)
carrying it through. Missing second-line data (too few legal moves for a real alternative, or the
engine didn't report one) is treated as "no alternative" — conservatively not brilliant, since
that absence itself is usually a sign the move was forced.

**Tightened afterward** — a flat cp gap doesn't behave consistently across the eval range, since
centipawns don't map linearly onto practical winning chances (a 150cp gap near equality is a real
difference; the same gap between two already-crushing lines is noise). `cpToWinPercent()` now
converts both lines through the standard logistic cp→win% curve (same one Lichess uses for its
accuracy stat) before comparing, with the gap threshold expressed in win-probability points
(`FORCED_ALTERNATIVE_WIN_PCT_GAP = 10`) instead of raw cp. Also added a blowout guard
(`BLOWOUT_WIN_PCT_MARGIN = 45`): outside roughly a 5%-95% win-probability window for whoever's
moving, a sacrifice never counts as brilliant regardless of the alternative gap — giving up
material in an already-decided position isn't a meaningful risk, which a flat cp gap alone
couldn't express. The mate carve-out is exempt from the blowout guard (forced mates are inherently
"decided" by definition — that's not disqualifying there).
- **Area:** engine (`src/lib/stockfishEngine.ts`), move tagging (`src/lib/coachingEngine.ts`),
  types (`src/types.ts`)

### On-board move-quality icons (Chess.com-style badges), not just text
Went with Chess.com's own badge art (used with permission, same basis as the move-sound MP3s),
covering all six tags `coachingEngine.ts` produces — best/good/book/inaccuracy/mistake/blunder —
though the user also supplied brilliant/great/excellent/miss icons that go unused since the
coaching engine doesn't emit those tags today. Reused the existing square-relative-overlay
pattern `Board.tsx` already had for the mated-king highlight: the badge is just another
`customSquareStyles` entry (a `backgroundImage` in the square's top-right corner rather than a
plain `backgroundColor`), so it composes cleanly if a badge square happens to coincide with a
highlight/checkmate square. Since `MoveNode` doesn't store the destination square of its own
move, added `destinationSquareForNode` (`gameTree.ts`) to derive it on demand by replaying the
node's SAN against its parent's FEN — reusing `tryMoveSan`, the same helper the best-move/hint
reveal already relies on. Scoped to the currently-viewed move only (mainline or variation alike),
mirroring the text explanation panel's own scope; no move-list changes.
- **Area:** board UI / coaching feedback (`src/components/Board.tsx`, `src/lib/gameTree.ts`,
  `public/badges/`)

### A browser extension that opens a just-played game straight from chess.com
Built as a Manifest V3 extension (`extension/`): a content script injects a "Review on Anahess"
button into chess.com game pages, which reads the game ID straight out of the page URL and opens
this app to that game — no manual username-search/game-list step. A background service worker
relays opening the options page (Chess.com username config) since content scripts can't do that
directly. Ships pointed at the deployed `anahess.vercel.app`. See the related fix below for the
live-game-completion edge case this surfaced.
- **Area:** new feature / browser extension (`extension/manifest.json`,
  `extension/content-script.js`, `extension/background.js`, `extension/options.html`)

### "Review on Anahess" button didn't appear right after finishing a game, only on revisit
Reproduced live by playing a real game through to completion (via browser automation) rather
than guessing. Root cause: right when a live game ends, the tab's URL is just `/game/{id}` — no
`/live/` or `/daily/` segment. That segment only appears via a separate route reached later (e.g.
clicking a row in Game History navigates fresh to `/game/live/{id}?username=...`).
`extractGameId()`'s regex required the segment, so it silently returned `null` immediately after
a game finished — a gap in the original design spec's URL research, which had only verified
already-archived games reached via history, not the live-play-to-finish transition itself. Made
the `live|daily` segment optional in the regex so both URL forms resolve to the same game ID.
Also broadened `manifest.json`'s content-script match to all of chess.com (was
`/game/live/*`/`/game/daily/*` only) as insurance against any other in-place-navigation edge
case, since the script's own `extractGameId()` gate already keeps the button off non-game pages.
Separately, also renamed the Vercel project (`chesscom-review-extension` → `anahess`, now served
from `anahess.vercel.app`) and updated the extension's hardcoded `ANAHESS_URL` to match, for
naming consistency with the rest of the project.
- **Area:** browser extension (`extension/manifest.json`, `extension/content-script.js`)

### No sound effects on moves
Added Chess.com-style move sounds (their own default-theme MP3s, used with permission granted
directly to the user — see `public/sounds/`), covering move/capture/castle/check/promotion, plus
a checkmate combo (check sound + game-end sound together). A pure `soundAssetsForSan` classifier
(`src/lib/moveSound.ts`) reads the SAN chess.js already produces (`x`/`+`/`#`/`O-O`/`=`) to pick
the sound, with checkmate/check taking priority over capture/castle/promotion when a move is more
than one of those at once. Distinguishes move-self vs. move-opponent (chess.com's own distinction)
by ply parity against the searched player's color, even though this app only ever replays past
games rather than facing a live opponent. Plays everywhere the current move/ply changes — dragging
a piece, the best-move/hint reveal buttons, arrow-key navigation, and the ⏮◀▶⏭/Play move controls —
not just on newly-played moves, since replaying an analyzed game is the primary way this app gets
used. A 🔊/🔇 toggle next to the Best-move/Hint buttons mutes/unmutes, persisted to localStorage.
Considered generating the sounds programmatically (synthesized wood-knock samples) to sidestep
licensing entirely, and separately checked two "grab something free online" options — Lichess's
own sound set (not in their repo's permissive-license exceptions list, so it'd carry AGPL baggage)
and Kenney.nl's CC0 packs (clean license, but a JS-driven zip download, not scriptable, and not
chess-specific) — before the user supplied Chess.com's own asset URLs with permission to use them.
- **Area:** board UI / feel (`src/lib/moveSound.ts`, `src/lib/soundPlayer.ts`, `src/App.tsx`,
  `public/sounds/`)

### Accuracy formula skipped a step, so it saturated to 0 too easily
The formula in `src/lib/accuracy.ts` (a public approximation of Chess.com's undisclosed
algorithm, [documented by Lichess](https://lichess.org/page/accuracy) after they calibrated it
to match Chess.com's numbers) is actually two steps: centipawn eval -> White's win probability
(sigmoid), THEN the *drop* in win probability a move caused -> accuracy (exponential decay). The
prior version skipped the win% conversion and fed raw centipawn loss straight into the decay,
which saturated to 0 far too easily since cp swings routinely run into the hundreds/thousands
while the decay expects a bounded 0-100 win-percentage-point drop. Added the missing
`centipawnToWinPercent` sigmoid step; accuracy now behaves like the real thing — one severe
blunder tanks it hard, but a side that's already thoroughly lost doesn't keep crashing toward 0
just because subsequent moves are also bad (little win% left to lose).
- **Area:** game list / data layer (`src/lib/accuracy.ts`)

### Some game endings are unclear — the termination reason doesn't always make sense
Turned out the original hypothesis (that `REASON_LABELS` was missing Chess.com result codes)
didn't hold up: cross-referencing Chess.com's full documented list of per-game `result` codes
(15 total, including variant-only ones like `kingofthehill`/`threecheck`/`bughousepartnerlose`)
showed `REASON_LABELS` already covers every code that actually appears on the per-game archive
endpoint this app uses. Followed up directly and the real ask was narrower: the termination text
alone doesn't make a checkmate ending visually obvious. Added a `checkmatedKingSquare` helper
(`src/lib/evalBar.ts`, next to the existing checkmate-detection logic used by the eval bar) that
reads the current FEN directly via chess.js rather than trusting the result-code text, and
highlights the mated king in a distinct red square on the board — works for the actual game
ending and for any variation line played out to a mate, not just the mainline.
- **Area:** game view / board UI (`src/lib/evalBar.ts`, `src/components/Board.tsx`, `src/App.tsx`)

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
