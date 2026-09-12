# Variation Exploration + Local Persistence — Design Spec

Date: 2026-09-12
Status: Approved for implementation planning

## Context

Backlog item (`docs/backlog.md`, "Needs fix" #1): "Want to jump to any position within a saved
game and move pieces freely from there, mirroring Chess.com's analysis board." Two options were
sketched there — an ephemeral sandbox (no persistence) or a real, persisted variation tree.

Discussion with the user landed on the persisted variation-tree option, specifically scoped to
**only** the games she actually opens and runs Stockfish analysis on — not her whole Chess.com
history. That scoping also answers "when do we persist," which was the open question hanging
over the variation-tree option originally.

## Goals

- Let her click/drag a piece from any position in a loaded game and play a move that diverges
  from the game's actual mainline.
- Off-mainline moves are recorded as a branch (variation), not discarded — she can navigate back
  to the mainline and back into the variation, same as Chess.com's analysis board.
- The moment a game is opened and Stockfish finishes analyzing it, that game (mainline + any
  variations explored on it) is saved to the browser's local IndexedDB store, keyed by the
  game's Chess.com URL.
- Reopening a previously analyzed game loads instantly from that local store — no re-running
  Stockfish, and any variations she'd previously explored are still there.
- Arrow-key navigation (already shipped) and the move list continue to work, now aware of
  branches instead of a single flat move sequence.

## Non-goals (this pass)

- **No engine evaluation of variation moves.** Only the original mainline gets Stockfish eval +
  coaching tags in this pass. A variation move shows on the board and in the move list with no
  eval/tag — same simplification the "ephemeral sandbox" option would have had. Live-evaluating
  variations is a reasonable future addition, not required here.
- **No cross-device sync, no backend.** Purely local to one browser profile, as discussed —
  closing the tab, closing the browser, or restarting the laptop all preserve the data; a
  different browser/profile, an incognito window, or "clear site data" do not.
- **No storage cap / eviction UI.** At an estimated 20–40 KB per analyzed game (see below), even
  years of regular use stays well under any realistic disk or browser-quota concern. Revisit only
  if usage patterns prove that estimate wrong.
- **No underpromotion.** The interactive board always auto-promotes to queen. Adding a
  promotion-choice dialog is a separate, small future task if ever needed.
- **Single mainline per game, arbitrarily many variations off it.** No "promote a variation to
  the mainline" feature in this pass.

## Storage design

**Mechanism:** IndexedDB, not `localStorage` — `localStorage`'s ~5–10 MB per-origin ceiling and
synchronous API don't fit a growing dataset of structured per-game analysis. IndexedDB is
async, has a much larger disk-proportional quota, and stores real JS objects without manual
JSON string-packing.

**No new runtime dependency.** A small hand-rolled promise wrapper around the native
`indexedDB` API is enough for this app's needs (single object store, get/put by key) — in
keeping with the project's existing minimal-dependency approach. `fake-indexeddb` is added as a
**dev**-only dependency so the wrapper can be unit-tested (jsdom, used by this project's Vitest
setup, doesn't implement IndexedDB).

**What's stored, keyed by the game's Chess.com URL (already the unique identifier used
elsewhere, e.g. `GameList`'s React key):**

```
{
  schemaVersion: number       // bumped whenever this shape changes
  pgn: string                 // the original PGN, for reference/re-derivation
  tree: GameTree              // mainline + all explored variations (see data model below)
  summary: GameSummary | null // whole-game coaching summary (mainline-only, unaffected by variations)
}
```

`schemaVersion` mismatches are treated as a cache miss (discard and re-analyze from scratch)
rather than attempting a migration — acceptable for a single-user local cache where "just
re-run Stockfish" is a cheap, always-available fallback.

**When it's written:** once, right when Stockfish finishes analyzing a newly-opened game
(mainline eval + coaching attached to the tree), and again on every subsequent move played in
that game session (mainline replay doesn't trigger a write; only actually playing a new move
does). Writes are small and human-paced (a person clicking/dragging pieces), so no debouncing
or write-batching is needed.

**Best-effort durability:** the app requests `navigator.storage.persist()` once on load, to
reduce (not eliminate) the chance the browser evicts this origin's storage under disk pressure.
This is fire-and-forget — no UI feedback on whether the browser granted it.

## Data model: the move tree

Replaces today's flat `ParsedGame.moves` / `fenAtPly` arrays (which only support a single
line) with a tree, so a position can have more than one move played from it.

```ts
interface MoveNode {
  id: string
  parentId: string | null       // null only for the root node
  san: string | null            // null only for the root node (no move led to the start position)
  fen: string                   // position AFTER this node's move (root: the starting position)
  isMainline: boolean           // true for nodes on the game's actual played line
  childIds: string[]            // more than one child = a branch point
  eval?: EvalResult             // set only for mainline nodes, after Stockfish finishes
  coached?: { tag: MoveTag; explanation: string }  // set only for mainline nodes
}

interface GameTree {
  rootId: string
  nodes: Record<string, MoveNode>
}
```

The existing flat-array `ParsedGame` type and `gameParser.parseGame()` are unchanged — they're
still how a fresh PGN gets turned into moves/FENs. A new pure module converts that flat output
into the initial (all-mainline) tree.

## Interaction model

- The board becomes interactive (draggable pieces) whenever a game is loaded, replacing today's
  `arePiecesDraggable={false}`.
- Dropping a piece attempts a chess.js move against the current node's FEN. An illegal move
  snaps back (today's board has no move input at all, so this is new either way). A legal move
  that matches an existing child of the current node (e.g. she's replaying a line she already
  explored) reuses that child rather than creating a duplicate branch; a legal move that doesn't
  match any existing child creates a new one.
- The move list renders the mainline as today, plus any variation lines nested under the move
  they branched from, each independently clickable/navigable.
- Arrow-key navigation moves one step along whichever line contains the current position:
  `ArrowRight` descends via a node's first child, `ArrowLeft` goes to the parent. Known v1
  limitation: if she arrows *out* of a variation back toward the mainline and then arrows
  forward again, she lands back on the mainline rather than back inside the variation she left —
  clicking the variation's move in the move list gets her straight back into it. Solving that
  cleanly needs extra "which line was I just on" state that isn't worth the complexity for a
  single-user practice tool; revisit only if it proves annoying in practice.
