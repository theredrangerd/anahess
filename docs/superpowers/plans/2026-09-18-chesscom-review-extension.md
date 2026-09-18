# Chess.com "Review on Anahess" Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One-click bridge from a finished Chess.com game to that exact game's analysis view in Anahess, via a Chrome extension button.

**Architecture:** A load-unpacked Chrome extension (Manifest V3) injects a button into Chess.com's finished-game pages; clicking it opens a new tab to the deployed Anahess app with `?chesscomUser=` and `?gameId=` query params, which Anahess reads on load to auto-run its existing fetch-by-username flow and auto-select the matching game. Anahess itself moves from dev-server-only to a real deployed Vercel URL for the first time.

**Tech Stack:** React + Vite + TypeScript (existing Anahess app), vanilla JS/HTML (extension, no build step), Vercel (static hosting).

**Spec:** `docs/superpowers/specs/2026-09-18-chesscom-review-extension-design.md`

## Global Constraints

- Extension: Chrome only (Manifest V3), no Firefox support.
- Extension: zero build step — plain JS/HTML/CSS, no `npm install`/compile required to load it.
- Extension: distributed via "Load unpacked" only, no Chrome Web Store listing.
- Extension: username is set once via extension options (`chrome.storage.sync`), never auto-detected from the page.
- Extension: game ID is read from the Chess.com URL path (`/game/live/{id}` or `/game/daily/{id}`), never scraped from PGN/move-list DOM.
- Anahess: no backend/database changes — query-param handling only, reusing the existing client-side fetch-by-username pipeline verbatim.
- Anahess: deployed to Vercel with an SPA rewrite so the existing `pushState`/`popstate` client-side routing keeps working on direct links/refresh.

---

## Task 1: Deep-link parsing/matching helpers (`src/lib/deepLink.ts`)

**Files:**
- Create: `src/lib/deepLink.ts`
- Test: `src/lib/deepLink.test.ts`

**Interfaces:**
- Consumes: `ChesscomGame` from `src/types.ts` (has a `url: string` field, e.g. `https://www.chess.com/game/live/123456789012`).
- Produces:
  - `parseDeepLinkParams(search: string): { chesscomUser: string; gameId: string } | null` — reads `chesscomUser`/`gameId` from a `location.search`-style string; returns `null` if either is missing or empty.
  - `extractGameId(gameUrl: string): string | null` — pulls the trailing numeric ID off a Chess.com game URL (the segment after `/game/live/` or `/game/daily/`); returns `null` if the URL doesn't match that shape.
  - `findGameById(games: ChesscomGame[], gameId: string): ChesscomGame | null` — finds the game in `games` whose `extractGameId(game.url)` equals `gameId`.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/deepLink.test.ts
import { describe, it, expect } from 'vitest'
import { parseDeepLinkParams, extractGameId, findGameById } from './deepLink'
import type { ChesscomGame } from '../types'

function makeGame(url: string): ChesscomGame {
  return {
    pgn: '1. e4 e5 *',
    url,
    end_time: 1700000000,
    time_control: '600',
    white: { username: 'alice', result: 'win' },
    black: { username: 'bob', result: 'checkmated' },
  }
}

describe('parseDeepLinkParams', () => {
  it('reads both params when present', () => {
    expect(parseDeepLinkParams('?chesscomUser=alice&gameId=12345')).toEqual({
      chesscomUser: 'alice',
      gameId: '12345',
    })
  })

  it('returns null when gameId is missing', () => {
    expect(parseDeepLinkParams('?chesscomUser=alice')).toBeNull()
  })

  it('returns null when chesscomUser is missing', () => {
    expect(parseDeepLinkParams('?gameId=12345')).toBeNull()
  })

  it('returns null when there is no query string at all', () => {
    expect(parseDeepLinkParams('')).toBeNull()
  })

  it('returns null when a param is present but empty', () => {
    expect(parseDeepLinkParams('?chesscomUser=&gameId=12345')).toBeNull()
  })
})

describe('extractGameId', () => {
  it('extracts the ID from a live game URL', () => {
    expect(extractGameId('https://www.chess.com/game/live/123456789012')).toBe('123456789012')
  })

  it('extracts the ID from a daily game URL', () => {
    expect(extractGameId('https://www.chess.com/game/daily/809900100')).toBe('809900100')
  })

  it('extracts the ID when the URL has a trailing query string', () => {
    expect(extractGameId('https://www.chess.com/game/live/123456789012?username=exampleuser')).toBe(
      '123456789012'
    )
  })

  it('returns null for a URL that does not match the expected shape', () => {
    expect(extractGameId('https://www.chess.com/games/archive')).toBeNull()
  })
})

describe('findGameById', () => {
  it('finds the game whose URL ID matches', () => {
    const games = [makeGame('https://www.chess.com/game/live/111'), makeGame('https://www.chess.com/game/live/222')]
    expect(findGameById(games, '222')).toBe(games[1])
  })

  it('returns null when no game matches', () => {
    const games = [makeGame('https://www.chess.com/game/live/111')]
    expect(findGameById(games, '999')).toBeNull()
  })

  it('returns null for an empty games list', () => {
    expect(findGameById([], '111')).toBeNull()
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/lib/deepLink.test.ts`
Expected: FAIL — `Cannot find module './deepLink'` (the file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

```typescript
// src/lib/deepLink.ts
// Supports the "Review on Anahess" Chrome extension's handoff: it opens
// Anahess with ?chesscomUser=<username>&gameId=<id> in the URL, and these
// helpers turn that into "auto-run the existing username fetch, then
// auto-select the matching game" — see docs/superpowers/specs/
// 2026-09-18-chesscom-review-extension-design.md.
import type { ChesscomGame } from '../types'

export interface DeepLinkParams {
  chesscomUser: string
  gameId: string
}

/** Reads chesscomUser/gameId from a `location.search`-style string. Both must be present and non-empty. */
export function parseDeepLinkParams(search: string): DeepLinkParams | null {
  const params = new URLSearchParams(search)
  const chesscomUser = params.get('chesscomUser')
  const gameId = params.get('gameId')
  if (!chesscomUser || !gameId) return null
  return { chesscomUser, gameId }
}

// Matches the trailing numeric ID off a Chess.com game URL, e.g.
// "https://www.chess.com/game/live/123456789012" or ".../game/daily/809900100",
// with or without a trailing query string.
const GAME_ID_PATTERN = /\/game\/(?:live|daily)\/(\d+)(?:\?.*)?$/

/** Extracts the numeric game ID from a Chess.com game URL, or null if the URL doesn't match that shape. */
export function extractGameId(gameUrl: string): string | null {
  const match = gameUrl.match(GAME_ID_PATTERN)
  return match ? match[1] : null
}

/** Finds the game in `games` whose Chess.com URL contains `gameId`, or null if none match. */
export function findGameById(games: ChesscomGame[], gameId: string): ChesscomGame | null {
  return games.find((g) => extractGameId(g.url) === gameId) ?? null
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/lib/deepLink.test.ts`
Expected: PASS (all 12 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/deepLink.ts src/lib/deepLink.test.ts
git commit -m "feat: add deep-link parsing/matching helpers for extension handoff"
```

---

## Task 2: Wire deep-link auto-load into `App.tsx`

**Files:**
- Modify: `src/App.tsx`
- Test: `src/App.test.tsx`

**Interfaces:**
- Consumes: `parseDeepLinkParams`, `findGameById` from `src/lib/deepLink.ts` (Task 1); existing `handleUsernameSubmit(name: string)`, `selectGame(index: number)`, `games: ChesscomGame[]`, `fetchState: FetchState` already in `App.tsx`.
- Produces: on mount, if `window.location.search` carries valid deep-link params, auto-submits that username and, once games load, auto-selects the matching game — falling back to the plain game list with an inline notice if no match is found. No change to behavior when params are absent.

- [ ] **Step 1: Write the failing tests**

Add to `src/App.test.tsx` (append a new `describe` block; follows the same `vi.mock('./lib/chesscomApi', ...)` and `fetchRecentGames` mock already set up at the top of the file):

```typescript
describe('App — deep link from the Chess.com review extension', () => {
  function setSearch(search: string) {
    window.history.replaceState({}, '', `/${search}`)
  }

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('auto-loads the username and opens the matching game when both params are present', async () => {
    setSearch('?chesscomUser=alice&gameId=222')
    vi.mocked(fetchRecentGames).mockResolvedValue([
      makeGame('https://www.chess.com/game/live/111'),
      makeGame('https://www.chess.com/game/live/222'),
    ])

    render(<App />)

    // Jumps straight into the game view — no manual search step, no game list shown.
    await screen.findByText(/vs bob/i)
    expect(screen.queryByLabelText(/chess.com username/i)).toBeNull()
  })

  it('falls back to the game list with a notice when the game ID is not found', async () => {
    setSearch('?chesscomUser=alice&gameId=999')
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://www.chess.com/game/live/111')])

    render(<App />)

    await screen.findByText(/couldn't find that game/i)
    // Still lands on the normal game list, not a dead end.
    expect(screen.getByRole('button', { name: 'Review' })).toBeTruthy()
  })

  it('behaves exactly as before when no deep-link params are present', () => {
    render(<App />)

    expect(screen.getByLabelText(/chess.com username/i)).toBeTruthy()
    expect(fetchRecentGames).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- src/App.test.tsx -t "deep link"`
Expected: FAIL — first two tests time out/fail to find the expected text (no deep-link handling exists yet); third test should already pass since it describes current behavior.

- [ ] **Step 3: Implement the deep-link effect in `App.tsx`**

Add the import near the top, alongside the other `lib/` imports:

```typescript
import { parseDeepLinkParams, findGameById } from './lib/deepLink'
```

Add new state, next to the other `useState` declarations:

```typescript
const [deepLinkGameId, setDeepLinkGameId] = useState<string | null>(null)
const [deepLinkNotFound, setDeepLinkNotFound] = useState(false)
```

Add a mount-only effect, near the other top-level `useEffect`s (e.g. right after the `navigator.storage?.persist?.()` one):

```typescript
// Handoff from the "Review on Anahess" Chrome extension: it opens this
// app with ?chesscomUser=&gameId= in the URL. If present, skip the manual
// search step and jump straight to that game — see deepLink.ts and
// docs/superpowers/specs/2026-09-18-chesscom-review-extension-design.md.
useEffect(() => {
  const params = parseDeepLinkParams(window.location.search)
  if (!params) return
  setDeepLinkGameId(params.gameId)
  void handleUsernameSubmit(params.chesscomUser)
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [])
```

Add a second effect that watches for the fetch resolving, placed after the effect above:

```typescript
useEffect(() => {
  if (!deepLinkGameId || fetchState !== 'loaded') return
  const index = games.findIndex((g) => g === findGameById(games, deepLinkGameId))
  if (index === -1) {
    setDeepLinkNotFound(true)
  } else {
    selectGame(index)
  }
  setDeepLinkGameId(null)
}, [deepLinkGameId, fetchState, games])
```

In the render's game-list branch (the final `return` block, right above `{fetchState === 'loaded' && (`), add the notice:

```tsx
{deepLinkNotFound && (
  <p className="error">Couldn't find that game in your recent games — showing your full list instead.</p>
)}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- src/App.test.tsx`
Expected: PASS (all tests in the file, including the three new ones and every pre-existing test — confirms no regression).

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx src/App.test.tsx
git commit -m "feat: auto-load a game from chesscomUser/gameId deep-link params"
```

---

## Task 3: Deploy Anahess to Vercel

**Files:**
- Create: `vercel.json`

**Interfaces:**
- Consumes: nothing new — deploys the existing built app as-is (`npm run build` output).
- Produces: a stable `https://<project>.vercel.app` URL, referenced by Task 6's extension config.

**Note:** this task requires you (not the executor) to have already run `vercel login` in a terminal — that step is inherently interactive (browser-based auth) and can't be scripted. Everything below assumes that's done.

- [ ] **Step 1: Add the SPA rewrite config**

```json
// vercel.json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

This is required because `App.tsx` uses `pushState`/`popstate` for client-side navigation (game list ↔ game view) — without this rewrite, a direct link or refresh on any path other than `/` would 404 instead of serving `index.html`.

- [ ] **Step 2: Commit the config**

```bash
git add vercel.json
git commit -m "chore: add Vercel SPA rewrite config"
```

- [ ] **Step 3: Link and deploy**

Run: `npx vercel link` (accept defaults — link to a new project, or an existing one if already created)
Run: `npx vercel --prod`

Expected: a `https://<project-name>.vercel.app` URL is printed at the end of the deploy. **Write this URL down — it's needed verbatim in Task 6.**

- [ ] **Step 4: Verify the deploy manually**

Open the printed URL in a browser. Confirm:
- The username search form loads (same as `npm run dev` locally).
- Searching a real Chess.com username and selecting a game works end-to-end (fetch, board, engine analysis).
- Appending `?chesscomUser=<username>&gameId=<a real game's ID>` to the URL and loading it directly (not navigating from the home page) jumps straight into that game's view — this specifically confirms the SPA rewrite is working, since it's a direct load on a fresh path with query params.

---

## Task 4: Extension scaffold — `manifest.json`

**Files:**
- Create: `extension/manifest.json`

**Interfaces:**
- Produces: the Manifest V3 declaration that Tasks 5 and 6 plug into (`content_scripts` entry for `content-script.js`, `options_page` entry for `options.html`, `storage` permission for `chrome.storage.sync`).

- [ ] **Step 1: Write the manifest**

```json
// extension/manifest.json
{
  "manifest_version": 3,
  "name": "Review on Anahess",
  "version": "1.0.0",
  "description": "Adds a one-click button to Chess.com game pages that opens that game in Anahess for analysis.",
  "permissions": ["storage"],
  "options_page": "options.html",
  "content_scripts": [
    {
      "matches": ["https://www.chess.com/game/live/*", "https://www.chess.com/game/daily/*"],
      "js": ["content-script.js"],
      "css": ["content-script.css"],
      "run_at": "document_idle"
    }
  ]
}
```

- [ ] **Step 2: Verify it's valid JSON**

Run: `node -e "JSON.parse(require('fs').readFileSync('extension/manifest.json', 'utf8'))"`
Expected: no output, exit code 0 (parses cleanly).

- [ ] **Step 3: Commit**

```bash
git add extension/manifest.json
git commit -m "chore: scaffold extension manifest"
```

---

## Task 5: Extension options page (username setting)

**Files:**
- Create: `extension/options.html`
- Create: `extension/options.js`

**Interfaces:**
- Consumes: `chrome.storage.sync` (Manifest V3 extension API, available because `manifest.json` from Task 4 declares the `storage` permission).
- Produces: persists `{ chesscomUsername: string }` to `chrome.storage.sync`, read by `content-script.js` in Task 6.

- [ ] **Step 1: Write the options page**

```html
<!-- extension/options.html -->
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Review on Anahess — Settings</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 24px; max-width: 360px; }
    label { display: block; margin-bottom: 8px; font-weight: 600; }
    input { width: 100%; padding: 8px; box-sizing: border-box; margin-bottom: 12px; }
    button { padding: 8px 16px; }
    #status { margin-top: 12px; color: #2a7a2a; }
  </style>
</head>
<body>
  <h1>Review on Anahess</h1>
  <label for="username">Your Chess.com username</label>
  <input id="username" type="text" placeholder="e.g. example_user" />
  <button id="save">Save</button>
  <p id="status"></p>
  <script src="options.js"></script>
</body>
</html>
```

```javascript
// extension/options.js
// Persists the one-time Chess.com username setting that content-script.js
// reads on every button click — see
// docs/superpowers/specs/2026-09-18-chesscom-review-extension-design.md.
const usernameInput = document.getElementById('username')
const saveButton = document.getElementById('save')
const status = document.getElementById('status')

chrome.storage.sync.get(['chesscomUsername'], (result) => {
  if (result.chesscomUsername) {
    usernameInput.value = result.chesscomUsername
  }
})

saveButton.addEventListener('click', () => {
  const value = usernameInput.value.trim()
  if (!value) {
    status.textContent = 'Enter a username first.'
    status.style.color = '#a02020'
    return
  }
  chrome.storage.sync.set({ chesscomUsername: value }, () => {
    status.textContent = 'Saved.'
    status.style.color = '#2a7a2a'
  })
})
```

- [ ] **Step 2: Manual verification**

1. Open `chrome://extensions`, enable Developer Mode, click "Load unpacked", select the `extension/` folder. (Task 6 isn't done yet, so `content-script.js`/`content-script.css` referenced in the manifest don't exist — Chrome will show a warning icon on the extension card for the missing files; that's expected at this point and resolves once Task 6 is committed. The options page works independently of the content script.)
2. Click "Details" → "Extension options" on the loaded extension.
3. Type a username, click Save — confirm "Saved." appears.
4. Reload the options page — confirm the saved username is pre-filled.

- [ ] **Step 3: Commit**

```bash
git add extension/options.html extension/options.js
git commit -m "feat: add extension options page for Chess.com username"
```

---

## Task 6: Extension content script — button injection and handoff

**Files:**
- Create: `extension/content-script.js`
- Create: `extension/content-script.css`

**Interfaces:**
- Consumes: `chrome.storage.sync` (username saved by Task 5's options page); `window.location.pathname` (game ID, matching the `GAME_ID_PATTERN` shape from Task 1's `extractGameId`, though this is a separate vanilla-JS implementation since the extension has no build step to share code with `src/`).
- Produces: a "Review on Anahess" button visible on any `chess.com/game/live/*` or `chess.com/game/daily/*` page for a finished game; opens `<ANAHESS_URL>/?chesscomUser=<username>&gameId=<id>` in a new tab on click.

- [ ] **Step 1: Write the content script**

```javascript
// extension/content-script.js
// Injects a "Review on Anahess" button into Chess.com's finished-game
// pages. Anchored to the board's persistent icon row (Share/Add to
// Collection/Favorites/Flip Board) rather than Chess.com's own "Game
// Review" button, because that button only exists while Chess.com's own
// post-game modal is open — dismissing it removes "Game Review" from the
// page entirely. See docs/superpowers/specs/
// 2026-09-18-chesscom-review-extension-design.md for the verified DOM/URL
// findings this is built on.

// TODO after Task 3's deploy: replace with the real printed Vercel URL.
const ANAHESS_URL = 'https://anahess.vercel.app'

const BUTTON_ID = 'anahess-review-button'

function extractGameId(pathname) {
  const match = pathname.match(/\/game\/(?:live|daily)\/(\d+)/)
  return match ? match[1] : null
}

function findIconRow() {
  // Chess.com's persistent icon row includes a "Flip Board" control,
  // confirmed present regardless of the post-game modal's open/dismissed
  // state (see spec). Its accessible name is stable even if Chess.com
  // restyles the row's classes.
  const flipBoardButton = document.querySelector('[aria-label="Flip Board"]')
  return flipBoardButton ? flipBoardButton.parentElement : null
}

function handleButtonClick() {
  const gameId = extractGameId(window.location.pathname)
  if (!gameId) return

  chrome.storage.sync.get(['chesscomUsername'], (result) => {
    if (!result.chesscomUsername) {
      chrome.runtime.openOptionsPage()
      return
    }
    const url = `${ANAHESS_URL}/?chesscomUser=${encodeURIComponent(result.chesscomUsername)}&gameId=${encodeURIComponent(gameId)}`
    window.open(url, '_blank')
  })
}

function injectButton() {
  if (document.getElementById(BUTTON_ID)) return // already injected
  if (!extractGameId(window.location.pathname)) return // not a game page we recognize

  const iconRow = findIconRow()
  if (!iconRow) return

  const button = document.createElement('button')
  button.id = BUTTON_ID
  button.className = 'anahess-review-button'
  button.type = 'button'
  button.textContent = 'Review on Anahess'
  button.addEventListener('click', handleButtonClick)
  iconRow.appendChild(button)
}

injectButton()

// Chess.com is a React SPA — its own re-renders can replace the icon row
// (and with it, our injected button) without a full page navigation.
// Re-attempt injection whenever the DOM changes; injectButton() itself is
// a no-op if the button's already present, so this is safe to call often.
const observer = new MutationObserver(() => injectButton())
observer.observe(document.body, { childList: true, subtree: true })
```

```css
/* extension/content-script.css */
.anahess-review-button {
  margin-left: 8px;
  padding: 4px 10px;
  border-radius: 4px;
  border: none;
  background: #769656;
  color: white;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.anahess-review-button:hover {
  background: #5d7a44;
}
```

- [ ] **Step 2: Reload the extension and verify injection manually**

1. In `chrome://extensions`, click the reload icon on the "Review on Anahess" extension card (picks up the new files from Task 4's manifest, now that they exist).
2. Confirm the warning icon from Task 5's step 2 is gone.
3. Navigate to a finished Chess.com game (e.g. from `chess.com/games/archive`, click any past game).
4. Confirm the "Review on Anahess" button appears next to the Flip Board icon, both with Chess.com's own post-game modal open (default state on landing) and after dismissing it (✕).
5. With no username saved yet (fresh profile, or clear it via the options page): click the button, confirm it opens the extension's options page instead of a broken URL.
6. Save a real Chess.com username via options. Click the button again: confirm a new tab opens to `<ANAHESS_URL>/?chesscomUser=<that username>&gameId=<the game's numeric ID>` (compare the ID against the one in the Chess.com page's own URL bar).
7. Repeat steps 3-6 on a Daily game (`chess.com/game/daily/{id}`) to confirm both match patterns work.

- [ ] **Step 3: Commit**

```bash
git add extension/content-script.js extension/content-script.css
git commit -m "feat: inject Review on Anahess button into Chess.com game pages"
```

---

## Task 7: Point the extension at the deployed URL and do a full end-to-end pass

**Files:**
- Modify: `extension/content-script.js`

**Interfaces:**
- Consumes: the real Vercel URL from Task 3, Step 3.

- [ ] **Step 1: Update the URL constant**

In `extension/content-script.js`, replace the placeholder from Task 6 with the real deployed URL from Task 3:

```javascript
const ANAHESS_URL = 'https://<your-actual-project-name>.vercel.app'
```

(Replace `<your-actual-project-name>` with the exact URL Task 3, Step 3 printed — no trailing slash.)

- [ ] **Step 2: Reload the extension**

In `chrome://extensions`, click the reload icon on the extension card to pick up the change.

- [ ] **Step 3: Full end-to-end manual verification**

1. On a real finished Chess.com game (live or daily), click "Review on Anahess".
2. Confirm the new tab lands on the deployed Anahess app (not localhost).
3. Confirm it skips the manual search form entirely and opens directly into that exact game's analysis view — board, eval bar, move list all populated, no "couldn't find that game" notice.
4. Repeat once more on a *different* game to confirm it's not just coincidentally showing the same one each time.

- [ ] **Step 4: Commit**

```bash
git add extension/content-script.js
git commit -m "chore: point extension at deployed Anahess URL"
```

---

## Self-Review Notes

- **Spec coverage:** every Goal in the spec maps to a task — button-on-finished-game-page (Task 6), skip-manual-search (Tasks 1-2), zero-build-step extension (Tasks 4-6, plain JS/HTML throughout), Vercel deploy (Task 3). Every Non-goal is respected — no Web Store packaging, no Firefox manifest variant, no username auto-detection, no PGN scraping, no backend changes. The two "Not yet verified" items flagged in the spec's Known Limitations (React re-render survival, her account specifically) are addressed directly: the former by the `MutationObserver` in Task 6 plus its manual verification step; the latter is inherently something only manual testing on her machine can confirm, which is why every extension task ends in a manual verification step rather than an automated one.
- **Placeholder scan:** the one literal `TODO` (in Task 6's `ANAHESS_URL` constant) is intentional and immediately resolved by Task 7 — it's not a gap in the plan, it's the plan sequencing a value that doesn't exist until Task 3 runs.
- **Type consistency:** `extractGameId`/`findGameById` signatures in Task 1 match their usage in Task 2 exactly (`findGameById(games: ChesscomGame[], gameId: string): ChesscomGame | null`). `DeepLinkParams`'s `chesscomUser`/`gameId` field names match the query-param names used identically across Task 2 (`App.tsx`) and Task 6 (`content-script.js`)'s URL construction.
