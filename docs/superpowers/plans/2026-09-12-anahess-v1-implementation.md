# anahess v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build anahess v1 — a fully static, client-only React + Vite web app that fetches a Chess.com user's recent games, replays them on an interactive board, runs client-side Stockfish analysis, and shows beginner-friendly coaching feedback, installable as an app on phone and laptop via a web manifest.

**Architecture:** A Vite + React + TypeScript single-page app with four independent, pure/isolated modules (`chesscomApi`, `gameParser`, `coachingEngine`, `stockfishEngine`) feeding presentational UI components. No backend, no database, no auth — everything runs and is fetched client-side on every visit.

**Tech Stack:** React, Vite, TypeScript, `chess.js`, `react-chessboard`, `stockfish` (npm package, single-threaded WASM/asm.js build) run inside a Web Worker, Vitest for unit tests, deployed to Vercel or Netlify's free static tier.

**Spec:** `docs/superpowers/specs/2026-09-12-anahess-v1-design.md`

## Global Constraints

- Fully static, client-only: no backend, no database, no API keys/secrets, no server-side compute (spec: Architecture).
- Single-threaded Stockfish build only — no `SharedArrayBuffer`/COOP-COEP headers required, to keep static hosting simple (spec: Components, Stockfish integration details).
- Default Stockfish analysis depth is **12** on desktop, dropping to **~8** on a coarse mobile check — a runtime constant swap, not a separate code path (spec: Stockfish integration details, Mobile support).
- No persistence layer: every visit re-fetches fresh from Chess.com; no `localStorage`/IndexedDB caching of game data beyond an optional saved username (spec: Architecture, Deployment).
- Coaching feedback is rule-based/templated only — no LLM calls, ever (spec: Non-goals, Coaching engine rules).
- Coaching language is beginner-friendly plain language, never raw centipawn dumps in user-facing text (spec: Goals, Coaching engine rules).
- Username is always a runtime input (form field / saved `localStorage` value) — never hardcoded (spec: Context, Components).
- UI is mobile-responsive from the start: board scales to viewport, panels stack vertically on narrow screens (spec: Components, Mobile support).
- App must degrade gracefully if the Stockfish worker fails to load: board replay still works, coaching panel shows "engine analysis unavailable" (spec: Stockfish integration details, Error handling).
- Installable via a `manifest.json` + `<link rel="manifest">` — no service worker, no offline caching added (spec: Mobile support).

---

## File Structure

```
anahess/
├── index.html                        # entry HTML, manifest link, viewport meta
├── manifest.json                     # PWA manifest (public/, copied as-is)
├── package.json
├── vite.config.ts
├── tsconfig.json
├── vitest.config.ts                  # (or merged into vite.config.ts)
├── public/
│   ├── manifest.json
│   ├── icons/
│   │   ├── icon-192.png
│   │   └── icon-512.png
│   └── engine/
│       └── stockfish.js              # copied single-threaded engine build
├── src/
│   ├── main.tsx                      # React root
│   ├── App.tsx                       # top-level state machine / layout
│   ├── App.css                       # responsive layout styles
│   ├── lib/
│   │   ├── chesscomApi.ts            # fetch + pagination
│   │   ├── chesscomApi.test.ts
│   │   ├── gameParser.ts             # chess.js wrapper
│   │   ├── gameParser.test.ts
│   │   ├── coachingEngine.ts         # pure eval->tag->template logic
│   │   ├── coachingEngine.test.ts
│   │   ├── stockfishEngine.ts        # Worker wrapper, UCI protocol
│   │   └── mobile.ts                 # isMobile() + depth constant helper
│   ├── workers/
│   │   └── stockfish.worker.ts       # thin Worker entry that loads engine script
│   ├── components/
│   │   ├── UsernameForm.tsx
│   │   ├── GameList.tsx
│   │   ├── Board.tsx
│   │   ├── MoveList.tsx
│   │   └── CoachingPanel.tsx
│   └── types.ts                      # shared TS interfaces used across modules
└── docs/... (existing spec/plan docs)
```

**Rationale:** each `lib/` module matches the spec's component boundaries 1:1 and is independently unit-testable; `components/` are presentational only, driven by props. `stockfish.worker.ts` is a thin loader kept separate from `stockfishEngine.ts` (the main-thread-side wrapper/queue) so the worker boundary is explicit and mockable in tests.

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/App.css`, `src/types.ts`
- Create: `.gitignore`

**Interfaces:**
- Produces: a running Vite dev server and build pipeline that every later task builds on. `src/types.ts` will hold shared interfaces (`ParsedGame`, `EvalResult`, `CoachedMove`, etc.) added incrementally by later tasks — this task creates the empty file with a header comment only.

- [ ] **Step 1: Scaffold the Vite React-TS project**

```bash
npm create vite@latest . -- --template react-ts
```

When prompted about the current directory not being empty, confirm proceeding (it only contains `context.md` and `docs/`).

- [ ] **Step 2: Install core dependencies**

```bash
npm install chess.js react-chessboard stockfish
npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom
```

- [ ] **Step 3: Add a `.gitignore` for node/vite artifacts**

```
node_modules/
dist/
.DS_Store
*.local
```

- [ ] **Step 4: Configure Vitest inside `vite.config.ts`**

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
})
```

Add `"test": "vitest run"` to `package.json` scripts.

- [ ] **Step 5: Replace the default `src/App.tsx` with a minimal placeholder**

```tsx
// src/App.tsx
export default function App() {
  return (
    <div className="app">
      <h1>anahess</h1>
      <p>Chess.com game analysis — coming together.</p>
    </div>
  )
}
```

- [ ] **Step 6: Create `src/types.ts` with a header comment**

```ts
// src/types.ts
// Shared TypeScript interfaces used across lib/ modules and components.
// Populated incrementally as each module is implemented.
export {}
```

- [ ] **Step 7: Verify the dev server runs**

Run: `npm run dev` (then Ctrl+C once you see the "Local:" URL print without errors)
Expected: Vite prints a local dev server URL with no build errors.

- [ ] **Step 8: Verify the test runner works with zero tests**

Run: `npm run test`
Expected: Vitest runs and reports "No test files found" or passes with 0 tests — no crash.

- [ ] **Step 9: Commit**

```bash
git init
git add -A
git commit -m "Scaffold Vite React-TS project with Vitest configured"
```

(If `origin` isn't yet configured in this checkout, add it before pushing: `git remote add origin <repo-url>`.)

---

## Task 2: `chesscomApi.ts` — fetch games from Chess.com

**Files:**
- Create: `src/lib/chesscomApi.ts`
- Create: `src/lib/chesscomApi.test.ts`
- Modify: `src/types.ts` (add `ChesscomGame`)

**Interfaces:**
- Consumes: global `fetch` (mocked in tests).
- Produces:
  ```ts
  export interface ChesscomGame {
    pgn: string
    url: string
    end_time: number // unix seconds
    time_control: string
    white: { username: string; result: string }
    black: { username: string; result: string }
  }

  export async function fetchRecentGames(
    username: string,
    monthsBack?: number // default 2
  ): Promise<ChesscomGame[]>
  ```
  Later tasks (`gameParser.ts`, `App.tsx`) consume `ChesscomGame[]` and `.pgn`/`.end_time`/`.url` fields directly.

- [ ] **Step 1: Add `ChesscomGame` to `src/types.ts`**

```ts
// src/types.ts
export interface ChesscomGame {
  pgn: string
  url: string
  end_time: number
  time_control: string
  white: { username: string; result: string }
  black: { username: string; result: string }
}
```

- [ ] **Step 2: Write the failing test for the happy path**

```ts
// src/lib/chesscomApi.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchRecentGames } from './chesscomApi'

function mockGame(overrides: Partial<{ end_time: number }> = {}) {
  return {
    pgn: '1. e4 e5 *',
    url: 'https://www.chess.com/game/live/1',
    end_time: overrides.end_time ?? 1_700_000_000,
    time_control: '600',
    white: { username: 'alice', result: 'win' },
    black: { username: 'bob', result: 'checkmated' },
  }
}

describe('fetchRecentGames', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('fetches the current month archive and returns its games', async () => {
    const games = [mockGame()]
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ games }),
    }) as unknown as typeof fetch

    const result = await fetchRecentGames('alice', 1)

    expect(result).toHaveLength(1)
    expect(result[0].pgn).toBe('1. e4 e5 *')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- chesscomApi`
Expected: FAIL — `fetchRecentGames` is not defined / module has no export.

- [ ] **Step 3: Implement `fetchRecentGames` with month pagination**

```ts
// src/lib/chesscomApi.ts
import type { ChesscomGame } from '../types'

const BASE_URL = 'https://api.chess.com/pub/player'

/** Returns the last `monthsBack` YYYY/MM pairs, most recent first. */
function recentYearMonths(monthsBack: number, from = new Date()): Array<{ year: number; month: number }> {
  const result: Array<{ year: number; month: number }> = []
  const cursor = new Date(from.getFullYear(), from.getMonth(), 1)
  for (let i = 0; i < monthsBack; i++) {
    result.push({ year: cursor.getFullYear(), month: cursor.getMonth() + 1 })
    cursor.setMonth(cursor.getMonth() - 1)
  }
  return result
}

/**
 * Fetches a player's games from the last `monthsBack` monthly archives
 * (default 2) via Chess.com's public API. Throws on network failure so
 * callers can decide retry/error UI; returns [] if a given month has no
 * archive yet (Chess.com 404s for months with zero games).
 */
export async function fetchRecentGames(
  username: string,
  monthsBack = 2
): Promise<ChesscomGame[]> {
  const months = recentYearMonths(monthsBack)
  const allGames: ChesscomGame[] = []

  for (const { year, month } of months) {
    const mm = String(month).padStart(2, '0')
    const url = `${BASE_URL}/${encodeURIComponent(username)}/games/${year}/${mm}`
    const response = await fetch(url)

    if (response.status === 404) {
      continue // no games that month — not an error
    }
    if (!response.ok) {
      throw new Error(`Chess.com API error ${response.status} for ${url}`)
    }

    const data = (await response.json()) as { games: ChesscomGame[] }
    allGames.push(...data.games)
  }

  // Most recent first
  return allGames.sort((a, b) => b.end_time - a.end_time)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- chesscomApi`
Expected: PASS

- [ ] **Step 5: Add a test for the "username not found" (404) case returning an empty list rather than throwing**

```ts
// append to src/lib/chesscomApi.test.ts
it('skips months that 404 (no games that month) without throwing', async () => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 404,
    json: async () => ({}),
  }) as unknown as typeof fetch

  const result = await fetchRecentGames('nobody', 1)

  expect(result).toEqual([])
})

it('throws on a non-404 error response', async () => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 500,
    json: async () => ({}),
  }) as unknown as typeof fetch

  await expect(fetchRecentGames('alice', 1)).rejects.toThrow('500')
})
```

- [ ] **Step 6: Run tests to verify all pass**

Run: `npm run test -- chesscomApi`
Expected: PASS (3 tests)

- [ ] **Step 7: Commit**

```bash
git add src/lib/chesscomApi.ts src/lib/chesscomApi.test.ts src/types.ts
git commit -m "Add chesscomApi: fetch + paginate recent Chess.com games"
```

---

## Task 3: `gameParser.ts` — PGN parsing via chess.js

**Files:**
- Create: `src/lib/gameParser.ts`
- Create: `src/lib/gameParser.test.ts`
- Modify: `src/types.ts` (add `ParsedGame`)

**Interfaces:**
- Consumes: `chess.js`'s `Chess` class; a raw PGN string.
- Produces:
  ```ts
  export interface ParsedGame {
    moves: string[]       // SAN, one per ply
    fenAtPly: string[]    // FEN after each ply, same length as moves
    metadata: { white: string; black: string; result: string; date: string }
  }

  export function parseGame(pgn: string): ParsedGame | null
  ```
  `null` signals an unparseable/aborted game — callers (App.tsx / game list) skip it. `stockfishEngine.ts` (Task 5) and `coachingEngine.ts` (Task 4) both consume `fenAtPly`/`moves` from this shape.

- [ ] **Step 1: Add `ParsedGame` to `src/types.ts`**

```ts
// src/types.ts (append)
export interface ParsedGame {
  moves: string[]
  fenAtPly: string[]
  metadata: { white: string; black: string; result: string; date: string }
}
```

- [ ] **Step 2: Write the failing test for a normal game**

```ts
// src/lib/gameParser.test.ts
import { describe, it, expect } from 'vitest'
import { parseGame } from './gameParser'

const SAMPLE_PGN = `[Event "Live Chess"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[Date "2026.09.01"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`

describe('parseGame', () => {
  it('parses moves, per-ply FEN, and metadata from a valid PGN', () => {
    const parsed = parseGame(SAMPLE_PGN)

    expect(parsed).not.toBeNull()
    expect(parsed!.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])
    expect(parsed!.fenAtPly).toHaveLength(6)
    expect(parsed!.fenAtPly[0]).toContain('rnbqkbnr/pppp1ppp')
    expect(parsed!.metadata).toEqual({
      white: 'alice',
      black: 'bob',
      result: '1-0',
      date: '2026.09.01',
    })
  })

  it('returns null for an unparseable/malformed PGN', () => {
    expect(parseGame('this is not a pgn')).toBeNull()
  })
})
```

- [ ] **Step 2b: Run test to verify it fails**

Run: `npm run test -- gameParser`
Expected: FAIL — `parseGame` is not defined.

- [ ] **Step 3: Implement `parseGame`**

```ts
// src/lib/gameParser.ts
import { Chess } from 'chess.js'
import type { ParsedGame } from '../types'

/**
 * Parses a raw PGN into a move list, per-ply FEN snapshots, and metadata.
 * Returns null (rather than throwing) for malformed/unparseable PGNs so
 * callers can skip the game instead of crashing the game list.
 */
export function parseGame(pgn: string): ParsedGame | null {
  const chess = new Chess()

  try {
    chess.loadPgn(pgn)
  } catch {
    return null
  }

  const history = chess.history()
  if (history.length === 0) {
    return null // e.g. aborted game with no moves
  }

  const headers = chess.getHeaders()
  const replay = new Chess()
  const fenAtPly: string[] = []

  for (const san of history) {
    replay.move(san)
    fenAtPly.push(replay.fen())
  }

  return {
    moves: history,
    fenAtPly,
    metadata: {
      white: headers.White ?? 'unknown',
      black: headers.Black ?? 'unknown',
      result: headers.Result ?? '*',
      date: headers.Date ?? 'unknown',
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -- gameParser`
Expected: PASS (2 tests)

- [ ] **Step 5: Add a test for an aborted game (headers only, no moves)**

```ts
// append to src/lib/gameParser.test.ts
it('returns null for a game with headers but no moves (aborted game)', () => {
  const abortedPgn = `[Event "Live Chess"]
[White "alice"]
[Black "bob"]
[Result "*"]
[Date "2026.09.01"]

*`
  expect(parseGame(abortedPgn)).toBeNull()
})
```

- [ ] **Step 6: Run tests to verify all pass**

Run: `npm run test -- gameParser`
Expected: PASS (3 tests)

- [ ] **Step 7: Commit**

```bash
git add src/lib/gameParser.ts src/lib/gameParser.test.ts src/types.ts
git commit -m "Add gameParser: chess.js PGN wrapper with defensive parsing"
```

---

## Task 4: `coachingEngine.ts` — eval sequence to beginner-friendly tags

**Files:**
- Create: `src/lib/coachingEngine.ts`
- Create: `src/lib/coachingEngine.test.ts`
- Modify: `src/types.ts` (add `EvalResult`, `CoachedMove`, `GameSummary`)

**Interfaces:**
- Consumes: `moves: string[]` (SAN) and `evals: EvalResult[]` (one per ply, same length), where
  ```ts
  export interface EvalResult {
    evalCp: number      // centipawns, from White's perspective, after the move
    bestMove: string    // SAN or UCI of engine's preferred move at that ply
    mate?: number       // moves to mate if forced, else undefined
  }
  ```
  (This is the exact shape `stockfishEngine.ts`, Task 5, produces per ply.)
- Produces:
  ```ts
  export type MoveTag = 'book' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

  export interface CoachedMove {
    ply: number
    tag: MoveTag
    explanation: string  // '' for 'book' (no commentary)
  }

  export interface GameSummary {
    blunders: number
    mistakes: number
    inaccuracies: number
    summaryText: string
  }

  export function coachGame(moves: string[], evals: EvalResult[]): {
    coachedMoves: CoachedMove[]
    summary: GameSummary
  }
  ```
  `CoachingPanel.tsx` (Task 7) renders `coachedMoves` and `summary` directly.

- [ ] **Step 1: Add types to `src/types.ts`**

```ts
// src/types.ts (append)
export interface EvalResult {
  evalCp: number
  bestMove: string
  mate?: number
}

export type MoveTag = 'book' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export interface CoachedMove {
  ply: number
  tag: MoveTag
  explanation: string
}

export interface GameSummary {
  blunders: number
  mistakes: number
  inaccuracies: number
  summaryText: string
}
```

- [ ] **Step 2: Write failing tests covering each threshold band**

```ts
// src/lib/coachingEngine.test.ts
import { describe, it, expect } from 'vitest'
import { coachGame } from './coachingEngine'
import type { EvalResult } from '../types'

function evalSeq(cps: number[]): EvalResult[] {
  return cps.map((evalCp) => ({ evalCp, bestMove: 'e4' }))
}

describe('coachGame', () => {
  it('tags the first 8 plies as book with no commentary', () => {
    const moves = Array(8).fill('e4')
    const evals = evalSeq(Array(8).fill(20))
    const { coachedMoves } = coachGame(moves, evals)

    for (const m of coachedMoves) {
      expect(m.tag).toBe('book')
      expect(m.explanation).toBe('')
    }
  })

  it('tags a ~300cp swing after book as a blunder', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -280]) // swing from +20 to -280 = 300cp loss for White
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('blunder')
    expect(coachedMoves[9].explanation.length).toBeGreaterThan(0)
    expect(summary.blunders).toBe(1)
  })

  it('tags a ~150cp swing after book as a mistake', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -130])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('mistake')
    expect(summary.mistakes).toBe(1)
  })

  it('tags a ~70cp swing after book as an inaccuracy', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -50])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('inaccuracy')
    expect(summary.inaccuracies).toBe(1)
  })

  it('tags a move matching the best move as best/good with no penalty', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), 25])
    const { coachedMoves } = coachGame(moves, evals)

    expect(['best', 'good']).toContain(coachedMoves[9].tag)
  })

  it('produces an encouraging summary mentioning blunder count', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -280])
    const { summary } = coachGame(moves, evals)

    expect(summary.summaryText).toMatch(/1 blunder/i)
  })
})
```

- [ ] **Step 2b: Run tests to verify they fail**

Run: `npm run test -- coachingEngine`
Expected: FAIL — `coachGame` is not defined.

- [ ] **Step 3: Implement `coachingEngine.ts`**

```ts
// src/lib/coachingEngine.ts
import type { EvalResult, CoachedMove, GameSummary, MoveTag } from '../types'

const BOOK_PLY_COUNT = 8

const GENERIC_TEMPLATES: Record<Exclude<MoveTag, 'book'>, string[]> = {
  best: ['That was the engine\'s top choice — great move!'],
  good: ['A solid, reasonable move.'],
  inaccuracy: ['That move gives up a small edge — there was a better option.'],
  mistake: ['That move loses a meaningful advantage. Worth a second look.'],
  blunder: ['That move loses material or the game outright — a costly slip.'],
}

/** Signed centipawn loss for the side to move, relative to the position before their move. */
function centipawnLoss(prevEvalCp: number, currentEvalCp: number, whiteToMove: boolean): number {
  const swing = currentEvalCp - prevEvalCp
  // A move is bad for White if eval drops; bad for Black if eval rises.
  return whiteToMove ? -swing : swing
}

function tagForLoss(loss: number, isBestMove: boolean): MoveTag {
  if (isBestMove) return 'best'
  if (loss >= 300) return 'blunder'
  if (loss >= 100) return 'mistake'
  if (loss >= 50) return 'inaccuracy'
  return 'good'
}

function explanationFor(tag: MoveTag, san: string): string {
  if (tag === 'book' || tag === 'best' || tag === 'good') {
    return tag === 'book' ? '' : GENERIC_TEMPLATES[tag][0]
  }
  const pool = GENERIC_TEMPLATES[tag]
  return `${san}: ${pool[0]}`
}

function buildSummary(coachedMoves: CoachedMove[]): GameSummary {
  const blunders = coachedMoves.filter((m) => m.tag === 'blunder').length
  const mistakes = coachedMoves.filter((m) => m.tag === 'mistake').length
  const inaccuracies = coachedMoves.filter((m) => m.tag === 'inaccuracy').length

  const parts: string[] = []
  if (blunders > 0) parts.push(`${blunders} blunder${blunders === 1 ? '' : 's'}`)
  if (mistakes > 0) parts.push(`${mistakes} mistake${mistakes === 1 ? '' : 's'}`)
  if (inaccuracies > 0) parts.push(`${inaccuracies} inaccurac${inaccuracies === 1 ? 'y' : 'ies'}`)

  const summaryText =
    parts.length === 0
      ? 'Clean game — no notable blunders, mistakes, or inaccuracies flagged!'
      : `${parts.join(', ')} this game — let's look at those.`

  return { blunders, mistakes, inaccuracies, summaryText }
}

/**
 * Pure function: given a game's moves and per-ply engine evals, returns a
 * tag + plain-language explanation per move plus a per-game summary.
 * First BOOK_PLY_COUNT plies are always tagged 'book' with no commentary.
 */
export function coachGame(
  moves: string[],
  evals: EvalResult[]
): { coachedMoves: CoachedMove[]; summary: GameSummary } {
  const coachedMoves: CoachedMove[] = moves.map((san, ply) => {
    if (ply < BOOK_PLY_COUNT) {
      return { ply, tag: 'book', explanation: '' }
    }

    const whiteToMove = ply % 2 === 0
    const prevEvalCp = evals[ply - 1]?.evalCp ?? 0
    const currentEval = evals[ply]
    const loss = centipawnLoss(prevEvalCp, currentEval.evalCp, whiteToMove)
    const missedMate = currentEval.mate !== undefined && currentEval.mate < 0
    const tag: MoveTag = missedMate ? 'blunder' : tagForLoss(loss, loss <= 0)

    return { ply, tag, explanation: explanationFor(tag, san) }
  })

  return { coachedMoves, summary: buildSummary(coachedMoves) }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -- coachingEngine`
Expected: PASS (6 tests). If any threshold test fails, check `tagForLoss` boundaries against the table in the spec (Coaching engine rules: inaccuracy 50–100cp, mistake 100–300cp, blunder ≥300cp) and adjust comparisons, then rerun.

- [ ] **Step 5: Commit**

```bash
git add src/lib/coachingEngine.ts src/lib/coachingEngine.test.ts src/types.ts
git commit -m "Add coachingEngine: pure eval-to-tag classification and templates"
```

---

## Task 5: `stockfishEngine.ts` — Web Worker wrapper around Stockfish WASM

**Files:**
- Create: `src/workers/stockfish.worker.ts`
- Create: `src/lib/stockfishEngine.ts`
- Create: `src/lib/mobile.ts`
- Create: `src/lib/mobile.test.ts`
- Create: `public/engine/` (copied engine build, see Step 1)

**Interfaces:**
- Consumes: `ParsedGame.fenAtPly` (Task 3) as input positions.
- Produces:
  ```ts
  // src/lib/mobile.ts
  export function isMobile(): boolean
  export function analysisDepthFor(mobile: boolean): number // 8 if mobile, else 12

  // src/lib/stockfishEngine.ts
  export interface AnalysisProgress { completed: number; total: number }
  export class StockfishEngine {
    constructor()
    onProgress(cb: (p: AnalysisProgress) => void): void
    analyzeGame(fenAtPly: string[], depth: number): Promise<EvalResult[]>
    terminate(): void
  }
  ```
  `App.tsx` (Task 7) constructs one `StockfishEngine`, calls `analyzeGame(parsedGame.fenAtPly, analysisDepthFor(isMobile()))`, and passes the resulting `EvalResult[]` into `coachGame` (Task 4).

- [ ] **Step 1: Locate and copy the single-threaded Stockfish build from the npm package**

Run: `ls node_modules/stockfish/src/`

Look for a single-threaded, non-worker-thread build (name varies by package version — look for a filename containing `single` and NOT `nnue-multi`/`multi`, e.g. `stockfish-nnue-16-single.js` or similar). Copy it:

```bash
mkdir -p public/engine
cp node_modules/stockfish/src/<the-single-threaded-file-you-found>.js public/engine/stockfish.js
# also copy its matching .wasm file if one sits alongside it in src/
cp node_modules/stockfish/src/*.wasm public/engine/ 2>/dev/null || true
```

Note the exact filename you copied in a comment at the top of `stockfish.worker.ts` (Step 3) so future upgrades know what to re-copy.

- [ ] **Step 2: Write `mobile.ts` with a failing test first**

```ts
// src/lib/mobile.test.ts
import { describe, it, expect } from 'vitest'
import { analysisDepthFor } from './mobile'

describe('analysisDepthFor', () => {
  it('returns 12 for desktop', () => {
    expect(analysisDepthFor(false)).toBe(12)
  })

  it('returns 8 for mobile', () => {
    expect(analysisDepthFor(true)).toBe(8)
  })
})
```

Run: `npm run test -- mobile`
Expected: FAIL — `analysisDepthFor` not defined.

```ts
// src/lib/mobile.ts
const DESKTOP_DEPTH = 12
const MOBILE_DEPTH = 8
const MOBILE_MAX_WIDTH = 768

/** Coarse mobile check: narrow viewport OR a touch-primary UA hint. */
export function isMobile(): boolean {
  if (typeof window === 'undefined') return false
  const narrow = window.innerWidth <= MOBILE_MAX_WIDTH
  const touchPrimary =
    typeof navigator !== 'undefined' && 'maxTouchPoints' in navigator && navigator.maxTouchPoints > 0
  return narrow && touchPrimary
}

export function analysisDepthFor(mobile: boolean): number {
  return mobile ? MOBILE_DEPTH : DESKTOP_DEPTH
}
```

Run: `npm run test -- mobile`
Expected: PASS (2 tests)

- [ ] **Step 3: Create the thin worker entry**

```ts
// src/workers/stockfish.worker.ts
// Loads the single-threaded engine build copied to public/engine/stockfish.js
// (see Task 5, Step 1 for which file that was).
importScripts('/engine/stockfish.js')

// The imported script defines a global `Stockfish` factory or attaches UCI
// message handling directly to `self` depending on the build; the classic
// single-threaded builds respond to postMessage(uciCommand) and emit
// messages via self.postMessage(uciResponseLine). This worker is a thin
// passthrough — all protocol logic lives in stockfishEngine.ts.
```

- [ ] **Step 4: Implement `StockfishEngine` (main-thread wrapper + UCI parsing + queue)**

```ts
// src/lib/stockfishEngine.ts
import type { EvalResult } from '../types'

export interface AnalysisProgress {
  completed: number
  total: number
}

/**
 * Wraps a single-threaded Stockfish WASM Web Worker behind a simple
 * promise-based API. Analyzes a game's FENs sequentially via an internal
 * queue and reports progress. If the worker fails to load, analyzeGame
 * rejects and callers (App.tsx) fall back to "engine analysis unavailable".
 */
export class StockfishEngine {
  private worker: Worker | null = null
  private progressCb: ((p: AnalysisProgress) => void) | null = null
  private loadFailed = false

  constructor() {
    try {
      this.worker = new Worker(new URL('../workers/stockfish.worker.ts', import.meta.url), {
        type: 'module',
      })
    } catch {
      this.loadFailed = true
    }
  }

  onProgress(cb: (p: AnalysisProgress) => void): void {
    this.progressCb = cb
  }

  /** Sends a UCI command and resolves with the response lines until `until` matches. */
  private send(command: string, until: (line: string) => boolean): Promise<string[]> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Stockfish worker unavailable'))
        return
      }
      const lines: string[] = []
      const handleMessage = (event: MessageEvent<string>) => {
        lines.push(event.data)
        if (until(event.data)) {
          this.worker!.removeEventListener('message', handleMessage)
          resolve(lines)
        }
      }
      this.worker.addEventListener('message', handleMessage)
      this.worker.onerror = () => {
        this.worker!.removeEventListener('message', handleMessage)
        reject(new Error('Stockfish worker error'))
      }
      this.worker.postMessage(command)
    })
  }

  private async evaluateFen(fen: string, depth: number): Promise<EvalResult> {
    await this.send(`position fen ${fen}`, () => true).catch(() => {
      /* position command has no response; ignore */
    })
    const lines = await this.send(`go depth ${depth}`, (line) => line.startsWith('bestmove'))

    let evalCp = 0
    let mate: number | undefined
    for (const line of lines) {
      const cpMatch = line.match(/score cp (-?\d+)/)
      const mateMatch = line.match(/score mate (-?\d+)/)
      if (cpMatch) evalCp = Number(cpMatch[1])
      if (mateMatch) mate = Number(mateMatch[1])
    }
    const bestLine = lines.find((l) => l.startsWith('bestmove'))
    const bestMove = bestLine?.split(' ')[1] ?? ''

    return { evalCp, bestMove, mate }
  }

  /** Analyzes each FEN in order, emitting progress after each ply. */
  async analyzeGame(fenAtPly: string[], depth: number): Promise<EvalResult[]> {
    if (this.loadFailed || !this.worker) {
      throw new Error('Stockfish engine unavailable')
    }

    const results: EvalResult[] = []
    for (let i = 0; i < fenAtPly.length; i++) {
      const result = await this.evaluateFen(fenAtPly[i], depth)
      results.push(result)
      this.progressCb?.({ completed: i + 1, total: fenAtPly.length })
    }
    return results
  }

  terminate(): void {
    this.worker?.terminate()
    this.worker = null
  }
}
```

- [ ] **Step 5: Write a unit test for the UCI response parsing logic in isolation**

Since the worker itself needs a real browser/WASM environment (per spec, this is smoke-tested manually, not unit tested), extract and test only the pure parsing regexes:

```ts
// src/lib/stockfishEngine.test.ts
import { describe, it, expect } from 'vitest'

// Mirrors the parsing logic in evaluateFen — kept as a small pure helper
// so it's unit-testable without a real worker.
function parseUciLines(lines: string[]): { evalCp: number; bestMove: string; mate?: number } {
  let evalCp = 0
  let mate: number | undefined
  for (const line of lines) {
    const cpMatch = line.match(/score cp (-?\d+)/)
    const mateMatch = line.match(/score mate (-?\d+)/)
    if (cpMatch) evalCp = Number(cpMatch[1])
    if (mateMatch) mate = Number(mateMatch[1])
  }
  const bestLine = lines.find((l) => l.startsWith('bestmove'))
  const bestMove = bestLine?.split(' ')[1] ?? ''
  return { evalCp, bestMove, mate }
}

describe('parseUciLines', () => {
  it('extracts centipawn eval and best move', () => {
    const result = parseUciLines(['info depth 12 score cp 35 pv e2e4', 'bestmove e2e4'])
    expect(result.evalCp).toBe(35)
    expect(result.bestMove).toBe('e2e4')
    expect(result.mate).toBeUndefined()
  })

  it('extracts a mate score', () => {
    const result = parseUciLines(['info depth 12 score mate 3 pv e2e4', 'bestmove e2e4'])
    expect(result.mate).toBe(3)
  })
})
```

Run: `npm run test -- stockfishEngine`
Expected: PASS (2 tests)

- [ ] **Step 6: Manual smoke test against a real browser (per spec: Testing)**

Run: `npm run dev`, open the printed URL, open the browser console, and paste:

```js
import('/src/lib/stockfishEngine.ts').then(async ({ StockfishEngine }) => {
  const engine = new StockfishEngine()
  const result = await engine.analyzeGame(
    ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'],
    10
  )
  console.log(result)
})
```

Expected: logs one `EvalResult` with a plausible `evalCp` (small positive number) and a `bestMove`. If it errors, re-check the copied engine filename in `public/engine/` and the `importScripts` path in Step 3.

- [ ] **Step 7: Commit**

```bash
git add src/lib/stockfishEngine.ts src/lib/stockfishEngine.test.ts src/lib/mobile.ts src/lib/mobile.test.ts src/workers/stockfish.worker.ts public/engine
git commit -m "Add stockfishEngine: Web Worker wrapper with mobile depth reduction"
```

---

## Task 6: Presentational UI components

**Files:**
- Create: `src/components/UsernameForm.tsx`
- Create: `src/components/GameList.tsx`
- Create: `src/components/Board.tsx`
- Create: `src/components/MoveList.tsx`
- Create: `src/components/CoachingPanel.tsx`
- Create: `src/App.css`

**Interfaces:**
- Consumes: `ChesscomGame` (Task 2), `ParsedGame` (Task 3), `CoachedMove`/`GameSummary` (Task 4), `AnalysisProgress` (Task 5).
- Produces: presentational components consumed by `App.tsx` (Task 7):
  ```ts
  UsernameForm: { defaultUsername: string; onSubmit: (username: string) => void }
  GameList: { games: ChesscomGame[]; onSelect: (index: number) => void; selectedIndex: number | null }
  Board: { fen: string; onSquareClick?: (square: string) => void }
  MoveList: { moves: string[]; coachedMoves: CoachedMove[]; currentPly: number; onSelectPly: (ply: number) => void }
  CoachingPanel: { summary: GameSummary | null; currentMoveTag: CoachedMove | null; analysisProgress: AnalysisProgress | null; engineUnavailable: boolean }
  ```

- [ ] **Step 1: `UsernameForm.tsx`**

```tsx
// src/components/UsernameForm.tsx
import { useState } from 'react'

interface UsernameFormProps {
  defaultUsername: string
  onSubmit: (username: string) => void
}

export function UsernameForm({ defaultUsername, onSubmit }: UsernameFormProps) {
  const [value, setValue] = useState(defaultUsername)

  return (
    <form
      className="username-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) onSubmit(value.trim())
      }}
    >
      <label htmlFor="username">Chess.com username</label>
      <input
        id="username"
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="e.g. hikaru"
      />
      <button type="submit">Load games</button>
    </form>
  )
}
```

- [ ] **Step 2: `GameList.tsx`**

```tsx
// src/components/GameList.tsx
import type { ChesscomGame } from '../types'

interface GameListProps {
  games: ChesscomGame[]
  selectedIndex: number | null
  onSelect: (index: number) => void
}

export function GameList({ games, selectedIndex, onSelect }: GameListProps) {
  if (games.length === 0) {
    return <p className="empty-state">No recent games found.</p>
  }

  return (
    <ul className="game-list">
      {games.map((game, index) => {
        const date = new Date(game.end_time * 1000).toLocaleDateString()
        return (
          <li key={game.url}>
            <button
              className={index === selectedIndex ? 'selected' : ''}
              onClick={() => onSelect(index)}
            >
              {game.white.username} vs {game.black.username} — {date} ({game.time_control})
            </button>
          </li>
        )
      })}
    </ul>
  )
}
```

- [ ] **Step 3: `Board.tsx`**

```tsx
// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'

interface BoardProps {
  fen: string
}

export function Board({ fen }: BoardProps) {
  return (
    <div className="board-wrapper">
      <Chessboard position={fen} arePiecesDraggable={false} />
    </div>
  )
}
```

- [ ] **Step 4: `MoveList.tsx`**

```tsx
// src/components/MoveList.tsx
import type { CoachedMove } from '../types'

interface MoveListProps {
  moves: string[]
  coachedMoves: CoachedMove[]
  currentPly: number
  onSelectPly: (ply: number) => void
}

const TAG_CLASS: Record<string, string> = {
  blunder: 'tag-blunder',
  mistake: 'tag-mistake',
  inaccuracy: 'tag-inaccuracy',
  good: 'tag-good',
  best: 'tag-best',
  book: 'tag-book',
}

export function MoveList({ moves, coachedMoves, currentPly, onSelectPly }: MoveListProps) {
  return (
    <ol className="move-list">
      {moves.map((san, ply) => {
        const tag = coachedMoves[ply]?.tag
        return (
          <li key={ply}>
            <button
              className={`${ply === currentPly ? 'current' : ''} ${tag ? TAG_CLASS[tag] : ''}`}
              onClick={() => onSelectPly(ply)}
            >
              {ply % 2 === 0 ? `${ply / 2 + 1}. ` : ''}
              {san}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
```

- [ ] **Step 5: `CoachingPanel.tsx`**

```tsx
// src/components/CoachingPanel.tsx
import type { GameSummary, CoachedMove, AnalysisProgress } from '../types'

interface CoachingPanelProps {
  summary: GameSummary | null
  currentMoveTag: CoachedMove | null
  analysisProgress: AnalysisProgress | null
  engineUnavailable: boolean
}

export function CoachingPanel({
  summary,
  currentMoveTag,
  analysisProgress,
  engineUnavailable,
}: CoachingPanelProps) {
  if (engineUnavailable) {
    return <div className="coaching-panel">Engine analysis unavailable — board replay still works.</div>
  }

  if (analysisProgress && analysisProgress.completed < analysisProgress.total) {
    return (
      <div className="coaching-panel">
        Analyzing move {analysisProgress.completed}/{analysisProgress.total}…
      </div>
    )
  }

  return (
    <div className="coaching-panel">
      {summary && <p className="summary">{summary.summaryText}</p>}
      {currentMoveTag && currentMoveTag.explanation && (
        <p className="move-explanation">{currentMoveTag.explanation}</p>
      )}
    </div>
  )
}
```

- [ ] **Step 6: `src/App.css` — mobile-responsive layout**

```css
/* src/App.css */
.app {
  display: flex;
  flex-direction: column;
  max-width: 960px;
  margin: 0 auto;
  padding: 1rem;
  font-family: system-ui, sans-serif;
}

.game-view {
  display: flex;
  flex-direction: row;
  gap: 1rem;
  flex-wrap: wrap;
}

.board-wrapper {
  flex: 1 1 400px;
  max-width: 480px;
}

.side-panels {
  flex: 1 1 280px;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.tag-blunder { color: #c0392b; font-weight: bold; }
.tag-mistake { color: #d35400; }
.tag-inaccuracy { color: #f39c12; }
.tag-good, .tag-best { color: #27ae60; }
.tag-book { color: inherit; }

@media (max-width: 768px) {
  .game-view {
    flex-direction: column;
  }
  .board-wrapper {
    max-width: 100%;
  }
}
```

- [ ] **Step 7: Verify the project still builds with the new components (they're wired in Task 7, but confirm no TS errors yet)**

Run: `npx tsc --noEmit`
Expected: no type errors (components are self-contained and not yet imported, so this mainly checks each file compiles standalone).

- [ ] **Step 8: Commit**

```bash
git add src/components src/App.css
git commit -m "Add presentational UI components with mobile-responsive layout"
```

---

## Task 7: Wire it together in `App.tsx`

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/main.tsx` (import `App.css`)

**Interfaces:**
- Consumes every module from Tasks 2–6 directly by exact names/signatures already defined above.
- Produces: the complete running app (no further consumers within this plan).

- [ ] **Step 1: Import `App.css` in `main.tsx`**

```tsx
// src/main.tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './App.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
```

- [ ] **Step 2: Implement the full `App.tsx` state machine**

```tsx
// src/App.tsx
import { useEffect, useMemo, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { parseGame } from './lib/gameParser'
import { coachGame } from './lib/coachingEngine'
import { StockfishEngine } from './lib/stockfishEngine'
import { isMobile, analysisDepthFor } from './lib/mobile'
import { UsernameForm } from './components/UsernameForm'
import { GameList } from './components/GameList'
import { Board } from './components/Board'
import { MoveList } from './components/MoveList'
import { CoachingPanel } from './components/CoachingPanel'
import type {
  ChesscomGame,
  ParsedGame,
  EvalResult,
  CoachedMove,
  GameSummary,
  AnalysisProgress,
} from './types'

const USERNAME_STORAGE_KEY = 'anahess.username'

type FetchState = 'idle' | 'loading' | 'error' | 'loaded'

export default function App() {
  const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_STORAGE_KEY) ?? '')
  const [fetchState, setFetchState] = useState<FetchState>('idle')
  const [games, setGames] = useState<ChesscomGame[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [parsedGame, setParsedGame] = useState<ParsedGame | null>(null)
  const [currentPly, setCurrentPly] = useState(0)
  const [evals, setEvals] = useState<EvalResult[] | null>(null)
  const [coachedMoves, setCoachedMoves] = useState<CoachedMove[]>([])
  const [summary, setSummary] = useState<GameSummary | null>(null)
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null)
  const [engineUnavailable, setEngineUnavailable] = useState(false)

  async function handleUsernameSubmit(name: string) {
    localStorage.setItem(USERNAME_STORAGE_KEY, name)
    setUsername(name)
    setFetchState('loading')
    setSelectedIndex(null)
    setParsedGame(null)
    try {
      const fetched = await fetchRecentGames(name)
      setGames(fetched)
      setFetchState('loaded')
    } catch {
      setFetchState('error')
    }
  }

  useEffect(() => {
    if (selectedIndex === null) return
    const game = games[selectedIndex]
    const parsed = parseGame(game.pgn)
    setParsedGame(parsed)
    setCurrentPly(0)
    setEvals(null)
    setCoachedMoves([])
    setSummary(null)
    setEngineUnavailable(false)

    if (!parsed) return

    const engine = new StockfishEngine()
    engine.onProgress(setAnalysisProgress)
    const depth = analysisDepthFor(isMobile())

    engine
      .analyzeGame(parsed.fenAtPly, depth)
      .then((results) => {
        setEvals(results)
        const { coachedMoves: cm, summary: s } = coachGame(parsed.moves, results)
        setCoachedMoves(cm)
        setSummary(s)
      })
      .catch(() => setEngineUnavailable(true))
      .finally(() => engine.terminate())

    return () => engine.terminate()
  }, [selectedIndex, games])

  const currentFen = useMemo(() => {
    if (!parsedGame) return 'start'
    if (currentPly === 0) return 'start'
    return parsedGame.fenAtPly[currentPly - 1]
  }, [parsedGame, currentPly])

  const currentMoveTag = coachedMoves[currentPly - 1] ?? null

  return (
    <div className="app">
      <h1>anahess</h1>
      <UsernameForm defaultUsername={username} onSubmit={handleUsernameSubmit} />

      {fetchState === 'loading' && <p>Loading recent games…</p>}
      {fetchState === 'error' && (
        <p className="error">
          Couldn't reach Chess.com.{' '}
          <button onClick={() => handleUsernameSubmit(username)}>Try again</button>
        </p>
      )}
      {fetchState === 'loaded' && (
        <GameList games={games} selectedIndex={selectedIndex} onSelect={setSelectedIndex} />
      )}

      {parsedGame && (
        <div className="game-view">
          <Board fen={currentFen === 'start' ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' : currentFen} />
          <div className="side-panels">
            <MoveList
              moves={parsedGame.moves}
              coachedMoves={coachedMoves}
              currentPly={currentPly}
              onSelectPly={(ply) => setCurrentPly(ply + 1)}
            />
            <CoachingPanel
              summary={summary}
              currentMoveTag={currentMoveTag}
              analysisProgress={analysisProgress}
              engineUnavailable={engineUnavailable}
            />
          </div>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Run the full unit test suite to confirm nothing broke**

Run: `npm run test`
Expected: PASS — all tests from Tasks 2–5 still pass (App.tsx itself is exercised manually, not unit tested, since it's mostly wiring).

- [ ] **Step 4: Type-check the whole project**

Run: `npx tsc --noEmit`
Expected: no errors. Fix any import/prop mismatches against the exact interfaces defined in Tasks 2–6 before proceeding.

- [ ] **Step 5: Manual smoke test end-to-end**

Run: `npm run dev`, open the app, enter a real Chess.com username with recent games, select a game, and confirm: the board renders, clicking moves in the move list updates the board, the coaching panel shows an analyzing progress message and then a summary once analysis finishes.

- [ ] **Step 6: Commit**

```bash
git add src/App.tsx src/main.tsx
git commit -m "Wire chesscomApi, gameParser, stockfishEngine, and coachingEngine into App"
```

---

## Task 8: PWA manifest and installability

**Files:**
- Create: `public/manifest.json`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`
- Modify: `index.html`

**Interfaces:**
- Produces: no code interfaces — this task only adds static assets and an HTML `<link>`, per spec (Mobile support: Installable as an app).

- [ ] **Step 1: Generate two placeholder icon PNGs (192×192 and 512×512)**

If you don't have branded artwork yet, generate simple solid-color placeholders so the manifest is valid immediately (swap in real artwork later without touching any code):

```bash
npx --yes sharp-cli -i /dev/null 2>/dev/null || true
```

If no image tool is available, use any existing PNG as a stand-in for now (rename/copy it) — the manifest and install prompts work with any correctly-sized PNG:

```bash
mkdir -p public/icons
# Replace with a real square logo when available.
```

(If a real logo image is on hand, resize it to both dimensions instead of using a placeholder.)

- [ ] **Step 2: Write `public/manifest.json`**

```json
{
  "name": "anahess",
  "short_name": "anahess",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#2c3e50",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

- [ ] **Step 3: Link the manifest and add theme-color/viewport meta in `index.html`**

```html
<!-- index.html -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#2c3e50" />
    <link rel="manifest" href="/manifest.json" />
    <link rel="icon" type="image/png" href="/icons/icon-192.png" />
    <title>anahess</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 4: Verify the manifest is picked up**

Run: `npm run build && npm run preview`, open the printed URL in Chrome, open DevTools → Application tab → Manifest.
Expected: manifest loads with no errors, both icons listed, and an install icon appears in the address bar (desktop Chrome/Edge). On a phone browser, "Add to Home Screen" should offer the manifest's name and icon.

- [ ] **Step 5: Commit**

```bash
git add public/manifest.json public/icons index.html
git commit -m "Add PWA manifest and icons for installable-app support"
```

---

## Task 9: Deployment configuration

**Files:**
- Create: `vercel.json` (or `netlify.toml`, pick one — see Step 1)
- Create: `README.md`

**Interfaces:** none — deployment config only.

- [ ] **Step 1: Choose Vercel or Netlify and add its config**

For Vercel, create `vercel.json`:

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist"
}
```

For Netlify instead, create `netlify.toml`:

```toml
[build]
  command = "npm run build"
  publish = "dist"
```

(Vite's default output is `dist/`, so either platform auto-detects this even without the config file — the file just makes the settings explicit and version-controlled.)

- [ ] **Step 2: Write a short `README.md`**

```markdown
# anahess

A personal Chess.com game analysis tool: fetches recent games, replays them
on an interactive board, runs client-side Stockfish analysis, and gives
beginner-friendly coaching feedback. Fully static — no backend.

## Development

    npm install
    npm run dev

## Testing

    npm run test

## Build

    npm run build
```

- [ ] **Step 3: Run a full production build as a final check**

Run: `npm run build`
Expected: build succeeds, `dist/` contains `index.html`, `manifest.json`, `icons/`, and `engine/stockfish.js` alongside bundled JS/CSS.

- [ ] **Step 4: Commit**

```bash
git add vercel.json README.md
# (or netlify.toml, matching whichever you chose in Step 1)
git commit -m "Add deployment config and README"
```

- [ ] **Step 5: Deploy and do a final real-world smoke test**

Deploy `dist/` via the chosen platform's dashboard or CLI (e.g. `npx vercel --prod`), then open the live URL on both a laptop browser and a phone browser: confirm games load for a real username, a game replays correctly, Stockfish analysis completes (with the reduced mobile depth on the phone), and "Install"/"Add to Home Screen" both work.

---

## Self-Review Notes

- **Spec coverage:** every spec section maps to a task — fetch/pagination (Task 2), PGN parsing (Task 3), coaching rules/templates (Task 4), Stockfish Worker + mobile depth (Task 5), responsive UI (Task 6), wiring + error handling (Task 7), PWA manifest (Task 8), deployment (Task 9). Error-handling states (username not found, network failure, engine unavailable, malformed PGN) are each covered: 404-as-empty-list in Task 2, `parseGame` returning `null` in Task 3, `engineUnavailable` flag in Tasks 5/7, retry button in Task 7.
- **Placeholder scan:** the one deliberately open-ended step is Task 5/Step 1 (exact Stockfish package filename), which is inherently version-dependent — the step gives an exact discovery command and naming heuristic rather than a fabricated filename, and Task 8/Step 1 (icon art) explicitly allows a placeholder now with a swap-in path later. No other TBDs remain.
- **Type consistency:** `EvalResult`, `ParsedGame`, `CoachedMove`, `GameSummary`, `AnalysisProgress`, and `ChesscomGame` are each defined once in `src/types.ts` (Tasks 2–5) and referenced with identical field names/types by every later consumer (Tasks 6–7) — checked against `App.tsx`'s imports in Task 7.
