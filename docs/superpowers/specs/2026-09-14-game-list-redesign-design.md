# Game list redesign — design

## Context

The current game list (`src/components/GameList.tsx`) is a flat list of single-line rows:
outcome badge, `username (rating) vs username (rating) — date (time_control)`. The user wants it
to mirror the richer format Chess.com's own "Game History" table uses (see reference screenshot
attached to the brainstorming conversation): per-player rows with a flag, rating, color, a
review action, an accuracy figure, move count, natural-language date, and a favorite toggle —
rendered in this app's own warm cream/coral/serif palette rather than Chess.com's dark table
styling.

This also requires data the app doesn't currently fetch or persist: player country (for the
flag), and an accuracy score derived from Stockfish analysis.

Overall guiding goal (per `docs/backlog.md`): emulate Chess.com's analysis functionality/UX,
not its visual identity.

## Goals

- Redesign the game list to show, per game: time control (icon + human label), both players'
  flag/username/rating/color/outcome, an accuracy figure per player (once available), move
  count, the date in natural language, a "Review" action, and a favorite toggle.
- Add a favorites filter so the list can show favorited games only.
- Fetch and cache player country once per username, forever (no TTL).
- Compute and persist an approximate accuracy score per player, only for games that have
  actually been analyzed (opened at least once) — no eager/bulk analysis of the whole list.

## Non-goals

- Exactly replicating Chess.com's real (proprietary) accuracy algorithm — we use the standard
  public ACPL→accuracy approximation instead, and say so in code.
- Eagerly/bulk-analyzing every game in the list to populate accuracy up front.
- Country flag images/assets — flag emoji only, derived from the ISO country code.
- Any change to how/when analysis itself runs (still triggered by opening a game).

## Data layer additions

### `src/lib/db.ts`: schema bump

`DB_VERSION` goes from 1 to 2. `onupgradeneeded` adds two new object stores alongside the
existing `games` store (already-guarded by `contains()` checks, so existing data is untouched):

- `countries` — key: lowercase Chess.com username, value: ISO-3166 country code string, or
  `null` for "looked up, but unknown/private" (so a failed/absent lookup isn't retried forever).
- `favorites` — key: game URL (same id used by the `games` store), value: `true`.

### `src/lib/countryLookup.ts`

`getCountryFlag(username): Promise<string | null>` — checks the `countries` store first; on a
miss, fetches `https://api.chess.com/pub/player/{username}`, reads the `country` field (a URL
like `.../pub/country/SG`), takes its last path segment as the ISO code, caches it, and returns
a flag emoji built from the two-letter code via Unicode regional indicator symbols. Returns
`null` (and caches `null`) if the profile fetch fails or the field is absent — callers render no
flag rather than erroring.

### `src/lib/favorites.ts`

Thin wrapper over the `favorites` store: `isFavorite(gameId)`, `setFavorite(gameId, value)`,
`getFavoriteIds(): Promise<Set<string>>` (used once on list load so the UI doesn't need a DB
round trip per row).

### `src/lib/timeControl.ts`

`formatTimeControl(tc: string): { icon: string; label: string }`, parsing Chess.com's raw
`time_control` string:
- `"600"` (seconds, no increment) → `{ icon: '⏱', label: '10 min' }`
- `"180+2"` (seconds+increment) → `{ icon: '⏱', label: '3 min + 2s' }`
- `"1/86400"` (days per move, correspondence) → `{ icon: '📅', label: '1 day' }`
- Anything unrecognized falls back to the raw string as `label` with the `⏱` icon, so a future
  Chess.com format variant degrades gracefully instead of crashing the list.

## Accuracy

`centipawnLoss` (currently private to `coachingEngine.ts`) is exported for reuse.

`src/lib/accuracy.ts` adds `computeAccuracy(moves: string[], evals: EvalResult[]): { white:
number; black: number }`, using each side's average centipawn loss (ACPL) across ALL of their
own moves — including the opening-book plies that `coachMove` tags `'book'` for coaching
purposes only; accuracy has no such exemption, matching Chess.com's own behavior — run through
the standard public approximation of Chess.com's accuracy formula:

```
accuracy = clamp(103.1668 * e^(-0.04354 * ACPL) - 3.1669, 0, 100)
```

This is a widely-used approximation, not Chess.com's actual (undisclosed) algorithm — noted in
a code comment so it isn't mistaken for an exact match.

`GameSummary` (in `types.ts`) gains `accuracy: { white: number; black: number }`. It's computed
right after `coachGame` in `App.tsx`'s analysis effect and flows through the existing `saveGame`
call — no new persistence path needed, since summary is already saved.

`src/lib/gamePersistence.ts` gains `loadGameSummaries(gameIds: string[]): Promise<Record<string,
GameSummary | null>>`, batch-reading (`Promise.all`) each game's cached `SavedGame.summary` (or
`null` if never analyzed). The game list uses this to show a real accuracy figure for games
you've already opened, and "—" for the rest.

## GameList UI

Each game becomes a two-row card: White's row above Black's, sharing one time-control
icon+label (left) and one favorite-heart toggle (right). Column structure, left to right:

`[time control] [players: flag, color swatch, username, rating, outcome badge] [accuracy]
[moves] [date] [Review button] [♡ favorite]`

- **Players column**: reuses the existing per-player outcome badge (Win/Loss/Draw) rather than
  Chess.com's literal numeric scoreline — consistent with how outcomes are shown everywhere else
  in this app.
- **Accuracy column**: the figure from `loadGameSummaries`, or "—" if that game hasn't been
  analyzed yet.
- **Moves column**: mainline move count from the cached tree (or PGN move count if unanalyzed —
  cheap to derive without a full parse).
- **Date column**: natural-language format (e.g. "Aug 21, 2026") instead of the current locale
  date string.
- **Review button**: explicit visual affordance for opening the game; the row stays clickable
  too (same handler), so both are valid ways in.
- **Favorite heart**: outlined/filled based on `favorites` state; toggling calls
  `setFavorite` and updates local state immediately (optimistic).
- **Favorites filter**: a toggle above the list ("Show favorites only"), local UI state in
  `GameList`, filtering the already-fetched `games` array — no new fetch involved.

Visually: our existing tokens (cream/charcoal, coral accent, Lora serif for player names,
system sans for the rest) — not Chess.com's dark table chrome.

## Testing

- `timeControl.ts`: unit tests per format (plain seconds, increment, daily, malformed fallback).
- `accuracy.ts`: unit tests against known ACPL→accuracy pairs, including the 0/100 clamp edges.
- `countryLookup.ts`: unit tests with a mocked `fetch` (hit, cache hit on second call, failure →
  cached `null`).
- `favorites.ts`: unit tests over the new IndexedDB store (get/set/toggle/list).
- `db.ts`: a schema-bump test confirming both new stores exist after opening a v1 database
  (regression coverage for the migration itself).
- `GameList.tsx`: component tests for the new two-row layout, Review button, favorite toggle,
  and the favorites-only filter.
