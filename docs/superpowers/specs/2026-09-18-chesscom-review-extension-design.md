# Chess.com "Review on Anahess" extension — Design Spec

Date: 2026-09-18
Status: Approved for implementation planning

## Context

Today, reviewing a just-finished Chess.com game in Anahess requires manually typing a
Chess.com username into the search form, finding the right game in the resulting list, and
clicking it — friction on top of the friction that already exists (Chess.com itself gates its
own "Game Review" behind a button). The goal is a one-click bridge: a Chrome extension that
adds a "Review on Anahess" button directly onto Chess.com's own pages, which opens Anahess
already showing that specific game.

This also requires Anahess to have a real deployed URL for the first time — today it's
dev-server-only (`npm run dev` on localhost). Deploying to Vercel is a prerequisite folded
into this project.

## Goals

- A "Review on Anahess" button appears on any Chess.com finished-game page
  (`/game/live/{id}` or `/game/daily/{id}`) — whether she's looking at it right after the
  game ends or revisits it later from game history. (Verified these are the same underlying
  page/URL pattern in both cases, not two separate ones to handle — see Components below.)
- Clicking it opens Anahess in a new tab, already showing that exact game's analysis view —
  no manual search step.
- Zero build step for the extension itself — a plain folder she can point Chrome's
  "Load unpacked" at, no `npm install`/compile required on her machine.
- Anahess is deployed to a stable `https://*.vercel.app` URL so this works without a local
  dev server running.

## Non-goals

- Chrome Web Store publishing (this stays load-unpacked/sideloaded — a two-person tool).
- Firefox or other non-Chromium browser support.
- Auto-detecting her Chess.com username from the page (she sets it once in extension
  options instead — see Approaches below).
- Scraping PGN/moves directly from Chess.com's DOM — the extension only needs to identify
  *which* game; Anahess re-fetches it via Chess.com's existing public API, same as it does
  for manual searches today.
- Any backend/database changes to Anahess — this only adds URL-param handling to the
  existing static client-only app.

## Architecture

Two new/changed pieces, plus a deploy step:

```
[Chess.com game page: /game/live/{id} or /game/daily/{id}]
        |
        v  content script injects a fixed button into the persistent icon row
        |  (Share/Add to Collection/Favorites/Flip Board — present regardless
        |  of post-game modal state)
[extension: content-script.js]
        |
        v  reads game ID from the URL path (not the DOM); reads stored
        |  username from chrome.storage
        |  on click: opens new tab
        v
https://<anahess>.vercel.app/?chesscomUser=<username>&gameId=<id>
        |
        v  App.tsx reads query params on load
[Anahess app: existing fetch-by-username flow, run automatically]
        |
        v  auto-selects the game matching gameId from the fetched list
[Existing game view: board, eval bar, coaching, move list]
```

- **Deploy**: Vercel project linked to this repo, with a rewrite/SPA fallback config so the
  existing `pushState`/`popstate`-based client-side navigation (game list ↔ game view)
  continues to work on refresh/direct links. User authenticates (`vercel login`)
  interactively; deploys thereafter are driven via the Vercel CLI.
- **Extension**: new top-level `extension/` folder in this repo, self-contained (no
  dependency on `src/` or `node_modules`), so it can be zipped/downloaded on its own and
  loaded unpacked without touching the rest of the repo.
- **Anahess app**: query-param handling added to `App.tsx`'s existing load flow; no new
  fetch/parsing logic since it reuses the current username-fetch pipeline (`chesscomApi.ts`)
  verbatim.

## Components

### `extension/manifest.json`
Manifest V3. Content script matches on `chess.com/game/live/*` and `chess.com/game/daily/*` —
**verified directly against the live site** (both a same-day game and a year-old one, both
live and daily types): a finished game's URL is always `chess.com/game/{live|daily}/{gameId}`,
with the ID as the literal path segment right after the type, regardless of any trailing
`?username=...` query string. One match pattern covers both "just-finished" and
"revisited-later" — they're the same page, not two different ones (see below). An options
page for the one-time username setting. No background service worker needed beyond what
Manifest V3 requires for the options page to persist storage.

### `extension/content-script.js`
- Extracts the Chess.com game ID directly from `window.location.pathname` (the segment after
  `/game/live/` or `/game/daily/`) — no DOM scraping needed for this part, since the ID is
  always in the URL.
- Injects a "Review on Anahess" button into the board's **persistent icon row**
  (Share/Add to Collection/Favorites/Flip Board, container class
  `game-icons-container-component`) — **confirmed present in both DOM states a finished game
  can be in**: with Chess.com's own post-game recap modal open (shown by default on landing
  on any finished game, old or new) and after it's dismissed. Deliberately *not* anchored next
  to Chess.com's own "Game Review" button, because that button only exists while their modal
  is open — dismissing it removes "Game Review" from the page entirely (replaced by an
  unrelated "Self Analysis" link). Anchoring to a persistent element instead means our button
  doesn't flicker in and out based on modal state.
  **Caught during live user testing**: Chess.com actually has *two* elements with
  `aria-label="Flip Board"` on the page — this bottom row's, and an unrelated, cramped
  top-right board-controls cluster (Settings/Voice Move/Focus/Theatre/Flip/Emoji Palette) that
  sits near the clock. A bare `[aria-label="Flip Board"]` query matches whichever comes first
  in DOM order (the cramped top one), landing the button somewhere visually broken — jerking
  around whenever the adjacent Settings gear expands, and only clickable after that expansion.
  The selector must be scoped to `.game-icons-container-component [aria-label="Flip Board"]`
  to reach the intended row.
- Watches for re-injection (e.g. via `MutationObserver` on the icon row's container) since
  this is a React SPA and Chess.com's own re-renders could otherwise wipe out a manually
  inserted node — **not yet verified in practice**, this is a known risk class for content
  scripts on React sites rather than something observed directly; needs confirming once the
  script is actually built and clicked through.
- On click: reads the stored username via `chrome.storage.sync.get`, builds
  `https://<anahess>.vercel.app/?chesscomUser=<username>&gameId=<id>`, opens it with
  `window.open` (new tab).
- If no username is stored yet, the button instead prompts her to the options page rather
  than failing silently.

### `extension/options.html` + `extension/options.js`
Minimal form: one text input for her Chess.com username, a save button, persisted via
`chrome.storage.sync`. No validation beyond non-empty — a wrong username just means Anahess's
existing fetch fails the same way it would from a manual typo today.

### Anahess app changes (`src/App.tsx`)
- On initial mount, check `window.location.search` for `chesscomUser` and `gameId`.
- If both present: pre-fill and auto-submit the existing username-search flow (same code
  path as manually typing a username and hitting search).
- Once that fetch resolves, find the game in the returned list whose Chess.com game ID
  matches `gameId` and select it — same code path as manually clicking a game row.
- If the ID isn't found in the fetched list (e.g. game older than the fetch window, or ID
  mismatch), fall back to the normal game list view with an inline note that the specific
  game wasn't found, rather than a dead end.
- If params are absent, behavior is entirely unchanged from today.

### Deploy (Vercel)
- `vercel link` against this repo; add a rewrite so all paths serve `index.html` (SPA
  fallback), matching how the app's client-side routing already works.
- No environment variables/secrets needed — this app is fully client-side and calls
  Chess.com's public API directly from the browser, same as it does today in dev.

## Data flow / error handling

- **Game not found by ID** (fetch window doesn't include it, or ID mismatch): show the game
  list with an inline notice instead of a blank/broken state.
- **No stored username in the extension**: button click routes to the options page instead
  of opening a broken Anahess URL.
- **Chess.com page structure not matched** (content script can't find a game ID or the
  expected DOM elements): button simply doesn't appear, rather than injecting something
  broken — fails quiet, not loud, consistent with this being a convenience layer on top of
  a flow (manual search) that always still works.
- **Anahess unreachable** (e.g. Vercel deploy down): normal browser "can't reach this page"
  behavior in the new tab; no special handling needed.

## Testing

- **Anahess app**: unit tests for the new query-param-handling logic in `App.tsx` — params
  present + game found, params present + game not found, params absent (unchanged
  behavior) — following the existing testing patterns in `App.test.tsx`.
- **Extension**: no automated test framework planned (a vanilla, dependency-free
  extension has no existing test harness in this repo to extend); verified manually against
  live Chess.com pages — both DOM states (modal open / modal dismissed) on a live game and a
  daily game, both with a stored username and with none set.
- **Deploy**: manual verification that a fresh page load and a direct link into the app both
  work post-deploy (confirms the SPA rewrite is correctly configured).

## Known limitations / open items for implementation

- **Verified directly** (2026-09-18, against the real `ExampleUser` Chess.com account, both
  live and daily game types, both a same-day and a year-old game): the URL pattern for game
  ID extraction, and that the persistent icon row survives both the post-game-modal-open and
  modal-dismissed DOM states. These were the two riskiest assumptions and are no longer
  guesses.
- **Not yet verified**: whether the injected button survives Chess.com's own React
  re-renders in practice (the `MutationObserver` re-injection approach is a standard pattern
  for this, but untested here specifically) — first thing to confirm once there's a working
  build to click through. Also untested: her account specifically, in case it renders a
  different UI variant (A/B test, different subscription tier) than the one inspected here.
- **Found and fixed via live user testing** (post-implementation, on the user's own laptop):
  the button initially landed in a cramped, jerky top-right board-controls cluster instead of
  the intended bottom icon row, because Chess.com has two separate elements with
  `aria-label="Flip Board"` and the original bare-attribute selector matched the wrong one —
  see `content-script.js`'s `findIconRow()` for the fix (scoped to
  `.game-icons-container-component`). This was exactly the kind of gap flagged above as
  "not yet verified in practice" — confirms live-browser testing was worth doing, not just a
  formality.
- No Firefox support (Chrome-only per requirements).
- No Web Store listing — every install is manual "Load unpacked," so an update means
  re-downloading the `extension/` folder and reloading it in `chrome://extensions`.
