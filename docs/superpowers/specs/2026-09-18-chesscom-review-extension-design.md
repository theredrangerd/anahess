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

- A "Review on Anahess" button appears on Chess.com in two places: the post-game screen
  right after a game ends, and any page where a specific completed game is being viewed
  (e.g. revisited later from game history/analysis).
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
[Chess.com game/post-game page]
        |
        v  content script watches for a completed game, injects button
[extension: content-script.js]
        |
        v  reads game ID from page URL/DOM; reads stored username from chrome.storage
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
Manifest V3. Content script matches on `chess.com/game/*` and `chess.com/analysis/*` (exact
match patterns to be confirmed against Chess.com's real URL structure during implementation —
Chess.com's live-game, archived-game, and analysis views may use different URL shapes and
each needs to be checked). An options page for the one-time username setting. No background
service worker needed beyond what Manifest V3 requires for the options page to persist
storage.

### `extension/content-script.js`
- Detects when a completed game is present on the page (post-game modal appearing, or page
  load on a specific game's URL/analysis view).
- Extracts the Chess.com game ID from the URL or page DOM.
- Injects a "Review on Anahess" button near Chess.com's own "Game Review" button (post-game
  screen) or in an equivalently visible spot (other game views).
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
  live Chess.com pages — post-game screen and a revisited game page, both with a stored
  username and with none set.
- **Deploy**: manual verification that a fresh page load and a direct link into the app both
  work post-deploy (confirms the SPA rewrite is correctly configured).

## Known limitations / open items for implementation

- Chess.com's exact DOM structure/URL patterns for the post-game screen vs. revisited-game
  view aren't confirmed yet — implementation will need to inspect the live site and may need
  to adjust selectors/match patterns from what's assumed above.
- No Firefox support (Chrome-only per requirements).
- No Web Store listing — every install is manual "Load unpacked," so an update means
  re-downloading the `extension/` folder and reloading it in `chrome://extensions`.
