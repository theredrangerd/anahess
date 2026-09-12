# anahess v1 — Design Spec

Date: 2026-09-12
Status: Approved for implementation planning

## Context

See `context.md` at the project root for full background. Summary: a personal, single-user
web app for the author's girlfriend to auto-fetch her Chess.com games, replay them on an
interactive board, run client-side Stockfish evaluation, and surface beginner-friendly
coaching feedback — without needing Chess.com's paid tiers or manual PGN export.

**Forward-looking note**: the long-term ambition is to eventually generalize this into a
multi-user product (to reduce reliance on Chess.com's paid analysis tools broadly). v1 is
explicitly single-user, but module boundaries below are chosen so that pivot doesn't require
a rewrite (e.g. username is a runtime input, not hardcoded; fetch/analysis/coaching logic
are independent of any specific user). No multi-user infrastructure (accounts, backend, DB)
is built in v1 — that's out of scope until there's a reason to build it.

## Goals (v1)

- Fetch her recent Chess.com games automatically from a username, no manual export.
- Replay any game move-by-move on an interactive board.
- Auto-run Stockfish analysis on every game on load, flagging blunders/mistakes/inaccuracies.
- Present coaching feedback in beginner-friendly plain language, not raw eval numbers.
- Zero hosting cost / zero backend — fully static, client-only deployment.
- Installable as an app icon on both phone and laptop (via a web app manifest), not just
  usable as a browser tab.

## Non-goals (v1)

- Multi-user accounts, auth, or a backend/database.
- Full game-history archive/caching — only recent games (last ~1-2 months) are fetched,
  freshly, on each visit.
- LLM-generated commentary — coaching is rule-based/templated only.
- Deep/tournament-strength analysis depth — shallow-medium depth is sufficient and fast.

## Architecture

Fully static, client-only React + Vite single-page app. No backend, no database, no API
keys or secrets. Deployed to Vercel or Netlify's free static-hosting tier.

```
[Chess.com Public API] --fetch (CORS-enabled JSON)--> [Browser]
        |
        v
  GET /pub/player/{username}/games/{YYYY}/{MM}  (recent months / last N games)
        |
        v
  chess.js parses each game's PGN -> move list, FEN per ply, metadata
        |
        v
  Game list UI (opponent, result, date, time control)
        |
        v  (user selects a game)
  Interactive board (react-chessboard) + move list, driven by chess.js game state
        |
        v  (automatically, on game load)
  Stockfish WASM in a Web Worker analyzes every position at fixed depth
  -> { evalCp, bestMove, mate? } per ply, reporting progress
        |
        v
  Coaching engine (pure function): eval sequence + moves -> per-move tag
  (blunder/mistake/inaccuracy/good/best/book) + plain-language explanation
        |
        v
  UI: board + tagged move list + coaching text panel + per-game summary
```

Every visit re-fetches fresh from Chess.com; there is no persistence layer. This trades a
few seconds of load/analysis time per visit for architectural simplicity (no storage,
no sync logic, always-current data).

## Components

Each module is independently testable and has a single clear responsibility:

- **`chesscomApi.ts`** — Given a username, fetches the relevant monthly archive(s) from
  Chess.com's public API, handles pagination across months, returns raw PGN strings plus
  basic metadata (Chess.com's list endpoint already includes result/opponent/time control).
  Username is a runtime input (form field, defaulting to a saved value), never hardcoded.
- **`gameParser.ts`** — Wraps `chess.js`. Takes a raw PGN, returns `{ moves[], fenAtPly[],
  metadata }`. Parses defensively — an unparseable/aborted game is skipped, not fatal.
- **`stockfishEngine.ts`** — Wraps a single-threaded Stockfish WASM build inside a Web
  Worker. Exposes `evaluatePosition(fen, depth) -> { evalCp, bestMove, mate? }`. Analyzes
  a game's positions sequentially via an internal queue, emitting progress events so the UI
  can show "analyzing move 12/34…". Single-threaded (no SharedArrayBuffer/COOP-COEP
  requirement) to keep static hosting simple — sufficient at the depth this app needs.
- **`coachingEngine.ts`** — Pure function. Takes the per-ply eval sequence + move list,
  returns a tag and plain-language explanation per flagged move (see rules below), plus a
  per-game summary. No side effects, no dependency on React or the engine/API modules —
  fully unit-testable against fixture data.
- **UI components** — `GameList`, `Board`, `MoveList`, `CoachingPanel`: presentational,
  driven entirely by props/state from the modules above. Built mobile-responsively from the
  start (CSS flex/grid layout, board scales to viewport width, panels stack vertically on
  narrow screens) rather than as a desktop-only layout retrofitted later.

## Stockfish integration details

- Runs in a **Web Worker** so WASM evaluation never blocks the UI thread; the board stays
  interactive and a progress indicator can update live during a game's analysis pass.
- Default analysis depth: **~12** (tunable constant). Deep enough to catch beginner-relevant
  tactics (hanging pieces, simple forks/pins) at roughly 0.2–0.5s per position, letting a
  ~40-move game finish analysis in a few seconds.
- **Mobile depth reduction**: on a coarse mobile check (viewport width and/or `navigator`
  device hints), analysis depth drops to **~8**. Still enough to catch beginner-relevant
  blunders/hanging pieces, but noticeably lighter on CPU/battery on a phone. Desktop/laptop
  keeps the depth-12 default. This is a simple runtime constant swap, not a separate code
  path.
- If the WASM engine fails to load (unsupported browser, blocked, etc.), the app degrades
  gracefully: board replay still works, and the coaching panel shows "engine analysis
  unavailable" instead of crashing.

## Coaching engine rules

Per-move classification by centipawn swing relative to the engine's best move at that ply:

| Tag | Threshold |
|---|---|
| Book | First ~8-10 ply (skip commentary) |
| Best/Good | Matches or is near engine's top choice |
| Inaccuracy | 50–100cp loss |
| Mistake | 100–300cp loss |
| Blunder | ≥300cp loss, or turns a winning/equal position into losing, or misses mate |

Each tag maps to a **template pool** that references move context where detectable (piece
moved, piece captured, check given, simple hanging-piece/undefended-square detection) —
e.g. "Your knight on f6 was left undefended and got captured for free" — falling back to a
generic template ("That move loses material") when a specific pattern isn't recognized.

Per-game summary aggregates counts (blunders/mistakes/good moves) and frames them
encouragingly for a beginner audience, e.g. "2 blunders, both in the middlegame — let's
look at those," rather than a bare stat dump.

## Error handling

- **Username not found / no games in range**: friendly empty-state message, not a raw error.
- **Chess.com network failure/rate limit**: retry once automatically, then show a manual
  "couldn't reach Chess.com, try again" retry button.
- **Stockfish worker fails to load**: app remains usable for board replay; coaching panel
  shows an "engine analysis unavailable" state.
- **Malformed/partial PGN** (e.g. aborted games): parsed defensively; unparseable games are
  skipped in the game list rather than crashing it.

## Testing

- **Unit tests**: `gameParser` (PGN → structured data, including malformed-PGN edge cases)
  and `coachingEngine` (eval sequences → correct tags/templates) — both pure functions,
  tested against fixture PGNs and fixture eval arrays.
- **Manual/integration checks**: Chess.com fetch and the Stockfish Web Worker are smoke-
  tested against the real API and a handful of real games rather than fully mocked/unit
  tested, since they involve network/WASM boundaries that are lower-value to mock deeply.

## Deployment

- `vite build` → static output deployed to Vercel or Netlify's free tier.
- No environment variables or secrets required — everything runs client-side.
- She accesses it via a bookmarked URL; her username can default via a saved constant or
  `localStorage` value, entered once through a simple input field.

## Mobile support

- The app is a normal responsive website, not a separate mobile build — same code, same
  deployment, no app-store distribution.
- **Layout**: board and panels use responsive CSS so the board scales to fit narrow
  viewports and side panels (move list, coaching panel) stack below the board instead of
  sitting beside it on small screens. `react-chessboard` supports drag/tap for moves, which
  works on touchscreens without extra work.
- **Performance**: Stockfish depth drops to ~8 on mobile (see Stockfish integration details
  above) to keep analysis time and battery/heat impact reasonable on phone hardware, which
  is weaker and throttles harder under load than a laptop.
- **Installable as an app (PWA manifest)**: a `manifest.json` (app name, theme color, and
  icons at standard sizes) plus a `<link rel="manifest">` in `index.html` makes the site a
  proper installable web app: "Add to Home Screen" on phone produces a real app icon that
  opens in a standalone window (no browser address bar), and desktop Chrome/Edge shows an
  "Install" option in the address bar that does the same on a laptop. No service worker and
  no offline caching are added — the manifest alone is enough for the installable-app
  experience; it still requires network access to fetch games each visit, same as opening it
  in a browser tab. This is a static file plus a couple of icon images, not a change to the
  app's architecture.
- **Not in scope for v1**: offline support, push notifications, background sync — installing
  it as an app changes how it looks/opens, not what it can do without a network connection.

## Tech stack summary

- React + Vite
- `chess.js` for PGN parsing / move validation / FEN generation
- `react-chessboard` for the interactive board UI
- Stockfish WASM (single-threaded build) in a Web Worker
- Web app manifest (`manifest.json`) for installable-app support on phone and laptop
- No backend, no database, no auth
