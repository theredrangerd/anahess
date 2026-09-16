# Game List Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the game list into per-game, two-row (White/Black) cards showing time
control, flag/rating/outcome per player, accuracy (once analyzed), move count, a natural-language
date, a Review action, and a persisted favorite toggle with a favorites-only filter — styled in
the app's existing warm palette, not Chess.com's own dark table chrome.

**Architecture:** New small pure/data modules (`timeControl`, `accuracy`, `countryLookup`,
`favorites`, plus additions to `gamePersistence` and `gameParser`) feed a rewritten `GameList`
component; `App.tsx` wires their data in via a few new effects and passes it down as props.
`db.ts` is generalized from a single hardcoded object store to multiple named stores so the new
`countries` and `favorites` stores can live alongside the existing `games` store.

**Tech Stack:** React + TypeScript, Vitest + Testing Library, IndexedDB (via the existing `db.ts`
wrapper, generalized here), chess.js, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-09-14-game-list-redesign-design.md`

## Global Constraints

- No eager/bulk analysis of the whole game list — accuracy shows "—" until a game has actually
  been opened and analyzed at least once (per spec's Goals/Non-goals).
- Country lookups cache forever, no TTL (per spec's Data layer section).
- Accuracy uses the stated public approximation formula exactly:
  `accuracy = clamp(103.1668 * e^(-0.04354 * ACPL) - 3.1669, 0, 100)` (per spec's Accuracy
  section) — not Chess.com's real, undisclosed algorithm.
- Visual styling uses the app's existing design tokens (`src/index.css`'s `--color-*`, `--radius*`,
  `--font-*`) — no Chess.com-style dark table chrome (per spec's GameList UI section).
- Flag rendering is emoji-only, no image assets (per spec's Non-goals).

---

### Task 1: Extract `centipawnLoss` into its own module

**Files:**
- Create: `src/lib/centipawnLoss.ts`
- Create: `src/lib/centipawnLoss.test.ts`
- Modify: `src/lib/coachingEngine.ts` (remove the local `centipawnLoss` definition, import it instead)

**Interfaces:**
- Produces: `centipawnLoss(prevEvalCp: number, currentEvalCp: number, whiteToMove: boolean): number`
  — used by Task 3's `accuracy.ts` as well as `coachingEngine.ts`. Extracted now so `accuracy.ts`
  can reuse it without an import cycle (`coachingEngine.ts` will later call into `accuracy.ts`
  for accuracy — see Task 3).

- [ ] **Step 1: Write the failing test**

```typescript
// src/lib/centipawnLoss.test.ts
import { describe, it, expect } from 'vitest'
import { centipawnLoss } from './centipawnLoss'

describe('centipawnLoss', () => {
  it("is positive when White's move makes the eval worse for White", () => {
    expect(centipawnLoss(20, -80, true)).toBe(100)
  })

  it("is negative when White's move improves the eval", () => {
    expect(centipawnLoss(20, 120, true)).toBe(-100)
  })

  it("is positive when Black's move makes the eval better for White (worse for Black)", () => {
    expect(centipawnLoss(20, 120, false)).toBe(100)
  })

  it("is negative when Black's move makes the eval worse for White (better for Black)", () => {
    expect(centipawnLoss(20, -80, false)).toBe(-100)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/centipawnLoss.test.ts`
Expected: FAIL — `Cannot find module './centipawnLoss'`

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/lib/centipawnLoss.ts
/**
 * Signed centipawn loss for the side to move, relative to the position
 * before their move. evalCp is always White-perspective (see EvalResult),
 * so a White move loses value when the eval drops (loss = -swing) and a
 * Black move loses value when the eval rises in White's favor
 * (loss = swing). Shared by coachingEngine.ts (move tagging) and
 * accuracy.ts (accuracy scoring) — kept in its own module so accuracy.ts
 * doesn't need to import from coachingEngine.ts (which will import
 * accuracy.ts back, for the whole-game accuracy figure in its summary).
 */
export function centipawnLoss(prevEvalCp: number, currentEvalCp: number, whiteToMove: boolean): number {
  const swing = currentEvalCp - prevEvalCp
  return whiteToMove ? -swing : swing
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/centipawnLoss.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Update coachingEngine.ts to use the extracted function**

In `src/lib/coachingEngine.ts`, delete the local `centipawnLoss` function definition (lines 30-37
in the current file) and add an import at the top:

```typescript
import { centipawnLoss } from './centipawnLoss'
```

- [ ] **Step 6: Run the full test suite to confirm nothing broke**

Run: `npx vitest run src/lib/coachingEngine.test.ts`
Expected: PASS (all existing tests, unchanged)

- [ ] **Step 7: Commit**

```bash
git add src/lib/centipawnLoss.ts src/lib/centipawnLoss.test.ts src/lib/coachingEngine.ts
git commit -m "refactor: extract centipawnLoss into its own module"
```

---

### Task 2: `timeControl.ts` — format Chess.com's raw time control string

**Files:**
- Create: `src/lib/timeControl.ts`
- Create: `src/lib/timeControl.test.ts`

**Interfaces:**
- Produces: `interface TimeControlDisplay { icon: string; label: string }` and
  `formatTimeControl(tc: string): TimeControlDisplay` — consumed by Task 10's `GameList.tsx`.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/timeControl.test.ts
import { describe, it, expect } from 'vitest'
import { formatTimeControl } from './timeControl'

describe('formatTimeControl', () => {
  it('formats a plain seconds value as minutes', () => {
    expect(formatTimeControl('600')).toEqual({ icon: '⏱', label: '10 min' })
  })

  it('formats a sub-minute value in seconds', () => {
    expect(formatTimeControl('30')).toEqual({ icon: '⏱', label: '30 sec' })
  })

  it('formats a value with increment', () => {
    expect(formatTimeControl('180+2')).toEqual({ icon: '⏱', label: '3 min + 2s' })
  })

  it('formats a daily (correspondence) time control in days', () => {
    expect(formatTimeControl('1/86400')).toEqual({ icon: '📅', label: '1 day' })
  })

  it('pluralizes multi-day daily time controls', () => {
    expect(formatTimeControl('1/259200')).toEqual({ icon: '📅', label: '3 days' })
  })

  it('falls back to the raw string for an unrecognized format', () => {
    expect(formatTimeControl('garbage')).toEqual({ icon: '⏱', label: 'garbage' })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/timeControl.test.ts`
Expected: FAIL — `Cannot find module './timeControl'`

- [ ] **Step 3: Write the implementation**

```typescript
// src/lib/timeControl.ts
// Chess.com's raw `time_control` string comes in three shapes:
//   "600"       -> plain seconds, no increment
//   "180+2"     -> seconds + per-move increment (also in seconds)
//   "1/86400"   -> daily/correspondence: always "1/<secondsPerMove>"
export interface TimeControlDisplay {
  icon: string
  label: string
}

const CLOCK_ICON = '⏱'
const DAILY_ICON = '📅'

function minutesOrSecondsLabel(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} sec`
  const minutes = totalSeconds / 60
  const rounded = Math.round(minutes * 10) / 10
  return `${rounded} min`
}

export function formatTimeControl(tc: string): TimeControlDisplay {
  const dailyMatch = tc.match(/^\d+\/(\d+)$/)
  if (dailyMatch) {
    const days = Number(dailyMatch[1]) / 86400
    return { icon: DAILY_ICON, label: `${days} day${days === 1 ? '' : 's'}` }
  }

  const incrementMatch = tc.match(/^(\d+)\+(\d+)$/)
  if (incrementMatch) {
    const [, baseSeconds, incrementSeconds] = incrementMatch
    return { icon: CLOCK_ICON, label: `${minutesOrSecondsLabel(Number(baseSeconds))} + ${incrementSeconds}s` }
  }

  const plainMatch = tc.match(/^(\d+)$/)
  if (plainMatch) {
    return { icon: CLOCK_ICON, label: minutesOrSecondsLabel(Number(plainMatch[1])) }
  }

  return { icon: CLOCK_ICON, label: tc }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/timeControl.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/timeControl.ts src/lib/timeControl.test.ts
git commit -m "feat: add formatTimeControl for the game list's time-control display"
```

---

### Task 3: `accuracy.ts` — approximate per-player accuracy, wired into `coachGame`

**Files:**
- Create: `src/lib/accuracy.ts`
- Create: `src/lib/accuracy.test.ts`
- Modify: `src/types.ts` (add `accuracy` to `GameSummary`)
- Modify: `src/lib/coachingEngine.ts` (`buildSummary` computes and includes accuracy)

**Interfaces:**
- Consumes: `centipawnLoss(prevEvalCp, currentEvalCp, whiteToMove): number` (Task 1); `EvalResult`
  (existing, `src/types.ts`).
- Produces: `interface AccuracyResult { white: number; black: number }` and
  `computeAccuracy(moves: string[], evals: EvalResult[]): AccuracyResult` — consumed by
  `coachingEngine.ts`'s `buildSummary` in this task, and read back out of `GameSummary.accuracy`
  by Task 7's `loadGameSummaries` and Task 10's `GameList.tsx`. `GameSummary` (in `types.ts`)
  gains a required `accuracy: AccuracyResult` field.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/accuracy.test.ts
import { describe, it, expect } from 'vitest'
import { computeAccuracy } from './accuracy'
import type { EvalResult } from '../types'

function evalSeq(cps: number[]): EvalResult[] {
  return cps.map((evalCp) => ({ evalCp, bestMove: 'e4' }))
}

describe('computeAccuracy', () => {
  it('gives ~100 accuracy to both sides when the eval never moves', () => {
    const moves = Array(6).fill('e4')
    const evals = evalSeq(Array(6).fill(20))
    const { white, black } = computeAccuracy(moves, evals)
    expect(white).toBeCloseTo(100, 0)
    expect(black).toBeCloseTo(100, 0)
  })

  it('gives low accuracy to a side that repeatedly blunders', () => {
    // ply 0, 2, 4 are White; the eval crashes after each of White's moves.
    const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7', 'Kd8']
    const evals = evalSeq([-500, -500, -1000, -1000, -1500, -1500])
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBeLessThan(20)
  })

  it('clamps accuracy at 100 even when a side gains rather than loses', () => {
    // Every White move improves things for White -> negative "loss" -> clamp at 100.
    const moves = ['e4', 'e5', 'Nf3', 'Nc6']
    const evals = evalSeq([50, 50, 400, 400])
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBe(100)
  })

  it('scores White and Black independently from the same interleaved move list', () => {
    // White plays perfectly (eval unchanged after White's moves); Black
    // blunders badly (eval swings hugely after Black's one move).
    const moves = ['e4', 'e5', 'Nf3', 'Nc6']
    const evals = evalSeq([20, 20, 20, 700])
    const { white, black } = computeAccuracy(moves, evals)
    expect(white).toBeGreaterThan(90)
    expect(black).toBeLessThan(50)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/accuracy.test.ts`
Expected: FAIL — `Cannot find module './accuracy'`

- [ ] **Step 3: Write the implementation**

```typescript
// src/lib/accuracy.ts
import { centipawnLoss } from './centipawnLoss'
import type { EvalResult } from '../types'

export interface AccuracyResult {
  white: number
  black: number
}

// Public, widely-used approximation of Chess.com's own (proprietary,
// undisclosed) accuracy algorithm, based on average centipawn loss (ACPL).
// NOT an exact match to Chess.com's real number — good enough as a rough
// per-player quality signal in the game list.
function accuracyFromAcpl(acpl: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * acpl) - 3.1669
  return Math.max(0, Math.min(100, raw))
}

function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

/**
 * Each side's approximate accuracy across ALL of their moves in `moves`
 * (including the opening-book plies coachingEngine.ts tags 'book' for
 * coaching purposes only — accuracy has no such exemption, matching
 * Chess.com's own behavior). `evals[i]` is the position after `moves[i]`,
 * same indexing convention as coachGame.
 */
export function computeAccuracy(moves: string[], evals: EvalResult[]): AccuracyResult {
  const whiteLosses: number[] = []
  const blackLosses: number[] = []

  moves.forEach((_, ply) => {
    const prevEvalCp = evals[ply - 1]?.evalCp ?? 0
    const currentEvalCp = evals[ply].evalCp
    const whiteToMove = ply % 2 === 0
    const loss = Math.max(0, centipawnLoss(prevEvalCp, currentEvalCp, whiteToMove))
    ;(whiteToMove ? whiteLosses : blackLosses).push(loss)
  })

  return {
    white: Math.round(accuracyFromAcpl(average(whiteLosses)) * 10) / 10,
    black: Math.round(accuracyFromAcpl(average(blackLosses)) * 10) / 10,
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/accuracy.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Add `accuracy` to `GameSummary` and wire it into `coachGame`**

In `src/types.ts`, update `GameSummary`:

```typescript
export interface GameSummary {
  blunders: number
  mistakes: number
  inaccuracies: number
  summaryText: string
  accuracy: { white: number; black: number }
}
```

In `src/lib/coachingEngine.ts`, add the import:

```typescript
import { computeAccuracy } from './accuracy'
```

Change `buildSummary`'s signature and body to accept and use `moves`/`evals`:

```typescript
function buildSummary(coachedMoves: CoachedMove[], moves: string[], evals: EvalResult[]): GameSummary {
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

  return { blunders, mistakes, inaccuracies, summaryText, accuracy: computeAccuracy(moves, evals) }
}
```

And update `coachGame`'s call site to pass them through:

```typescript
export function coachGame(
  moves: string[],
  evals: EvalResult[]
): { coachedMoves: CoachedMove[]; summary: GameSummary } {
  const coachedMoves: CoachedMove[] = moves.map((san, ply) =>
    coachMove(ply, san, evals[ply - 1], evals[ply])
  )

  return { coachedMoves, summary: buildSummary(coachedMoves, moves, evals) }
}
```

- [ ] **Step 6: Run the full coachingEngine test suite to confirm nothing broke**

Run: `npx vitest run src/lib/coachingEngine.test.ts`
Expected: PASS (all existing tests — none of them assert on `summary.accuracy`, so this is a
purely additive change)

- [ ] **Step 7: Typecheck to catch any other `GameSummary` construction site**

Run: `npx tsc -b --noEmit`
Expected: no errors (the only other place a `GameSummary` value flows through is
`gamePersistence.ts`'s `SavedGame.summary: GameSummary | null`, which doesn't construct one)

- [ ] **Step 8: Commit**

```bash
git add src/lib/accuracy.ts src/lib/accuracy.test.ts src/types.ts src/lib/coachingEngine.ts
git commit -m "feat: compute per-player accuracy as part of a game's summary"
```

---

### Task 4: Generalize `db.ts` to support multiple named object stores

**Files:**
- Modify: `src/lib/db.ts`
- Modify: `src/lib/db.test.ts`
- Modify: `src/lib/gamePersistence.ts` (update call sites to the new signature)
- Modify: `src/lib/gamePersistence.test.ts` (update the one direct `setItem` call)

**Interfaces:**
- Produces: `export const STORES = { GAMES: 'games', COUNTRIES: 'countries', FAVORITES:
  'favorites' } as const`; `type StoreName = (typeof STORES)[keyof typeof STORES]`;
  `getItem<T>(storeName: StoreName, key: string): Promise<T | undefined>`;
  `setItem<T>(storeName: StoreName, key: string, value: T): Promise<void>`;
  `deleteItem(storeName: StoreName, key: string): Promise<void>`;
  `getAllKeys(storeName: StoreName): Promise<IDBValidKey[]>` — consumed by Task 5
  (`countryLookup.ts`), Task 6 (`favorites.ts`), and Task 7's updated `gamePersistence.ts`.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/db.test.ts
import { describe, it, expect, afterEach } from 'vitest'
import { getItem, setItem, deleteItem, getAllKeys, STORES } from './db'

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('db', () => {
  it('returns undefined for a key that was never set', async () => {
    expect(await getItem(STORES.GAMES, 'missing')).toBeUndefined()
  })

  it('stores and retrieves a value by key', async () => {
    await setItem(STORES.GAMES, 'game-1', { pgn: '1. e4 e5 *' })
    expect(await getItem(STORES.GAMES, 'game-1')).toEqual({ pgn: '1. e4 e5 *' })
  })

  it('overwrites an existing value for the same key', async () => {
    await setItem(STORES.GAMES, 'game-1', { pgn: 'first' })
    await setItem(STORES.GAMES, 'game-1', { pgn: 'second' })
    expect(await getItem(STORES.GAMES, 'game-1')).toEqual({ pgn: 'second' })
  })

  it('deletes a value by key', async () => {
    await setItem(STORES.GAMES, 'game-1', { pgn: '1. e4 e5 *' })
    await deleteItem(STORES.GAMES, 'game-1')
    expect(await getItem(STORES.GAMES, 'game-1')).toBeUndefined()
  })

  it('keeps values under different keys independent', async () => {
    await setItem(STORES.GAMES, 'game-1', { pgn: 'one' })
    await setItem(STORES.GAMES, 'game-2', { pgn: 'two' })
    expect(await getItem(STORES.GAMES, 'game-1')).toEqual({ pgn: 'one' })
    expect(await getItem(STORES.GAMES, 'game-2')).toEqual({ pgn: 'two' })
  })

  it('keeps values under different stores independent, even with the same key', async () => {
    await setItem(STORES.GAMES, 'shared-key', 'game-value')
    await setItem(STORES.COUNTRIES, 'shared-key', 'country-value')
    expect(await getItem(STORES.GAMES, 'shared-key')).toBe('game-value')
    expect(await getItem(STORES.COUNTRIES, 'shared-key')).toBe('country-value')
  })

  it('getAllKeys returns every key currently stored in a store', async () => {
    await setItem(STORES.FAVORITES, 'game-1', true)
    await setItem(STORES.FAVORITES, 'game-2', true)
    const keys = await getAllKeys(STORES.FAVORITES)
    expect(new Set(keys)).toEqual(new Set(['game-1', 'game-2']))
  })

  it('adds the countries and favorites stores when upgrading from an existing v1 database', async () => {
    // Simulate a pre-existing v1 database (only the "games" store) by
    // opening it directly at version 1, before the generalized module
    // (which opens at the current DB_VERSION) ever touches it.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('anahess', 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('games')
      }
      req.onsuccess = () => {
        req.result.close()
        resolve()
      }
      req.onerror = () => reject(req.error)
    })

    // Exercising the new stores proves the upgrade added them — if it
    // hadn't, these would reject with "object store not found".
    await setItem(STORES.COUNTRIES, 'alice', 'US')
    expect(await getItem(STORES.COUNTRIES, 'alice')).toBe('US')
    await setItem(STORES.FAVORITES, 'game-1', true)
    expect(await getItem(STORES.FAVORITES, 'game-1')).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/db.test.ts`
Expected: FAIL — `getItem` etc. don't accept a `storeName` argument yet, `STORES`/`getAllKeys`
don't exist

- [ ] **Step 3: Write the implementation**

```typescript
// src/lib/db.ts
// Minimal promise-based wrapper around the browser's native IndexedDB —
// just enough for gamePersistence.ts, countryLookup.ts, and favorites.ts to
// get/set/delete/list values by key across a handful of named object
// stores. No library dependency; IndexedDB's callback API is small enough
// to wrap directly. Each call opens its own connection and closes it once
// the transaction completes, rather than keeping a connection open —
// simpler than pooling, and avoids leaving a dangling connection that
// would block a later `deleteDatabase` (e.g. in tests).

const DB_NAME = 'anahess'
const DB_VERSION = 2

export const STORES = {
  GAMES: 'games',
  COUNTRIES: 'countries',
  FAVORITES: 'favorites',
} as const

export type StoreName = (typeof STORES)[keyof typeof STORES]

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of Object.values(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name)
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  storeName: StoreName,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode)
      const request = run(tx.objectStore(storeName))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export function getItem<T>(storeName: StoreName, key: string): Promise<T | undefined> {
  return withStore<T>(storeName, 'readonly', (store) => store.get(key))
}

export function setItem<T>(storeName: StoreName, key: string, value: T): Promise<void> {
  return withStore(storeName, 'readwrite', (store) => store.put(value, key)).then(() => undefined)
}

export function deleteItem(storeName: StoreName, key: string): Promise<void> {
  return withStore(storeName, 'readwrite', (store) => store.delete(key)).then(() => undefined)
}

export function getAllKeys(storeName: StoreName): Promise<IDBValidKey[]> {
  return withStore(storeName, 'readonly', (store) => store.getAllKeys())
}
```

- [ ] **Step 4: Run db tests to verify they pass**

Run: `npx vitest run src/lib/db.test.ts`
Expected: PASS (8 tests)

- [ ] **Step 5: Update `gamePersistence.ts`'s call sites**

In `src/lib/gamePersistence.ts`:

```typescript
// src/lib/gamePersistence.ts
// Saves/loads a fully-analyzed game (mainline + coaching + any explored
// variations) to IndexedDB, keyed by the game's Chess.com URL. A schema
// version mismatch is treated as a cache miss rather than migrated — the
// caller's fallback is always "just re-analyze," which is cheap enough
// for a single-user local cache to not need real migrations.
import { getItem, setItem, STORES } from './db'
import type { GameSummary, GameTree } from '../types'

const SCHEMA_VERSION = 1

export interface SavedGame {
  schemaVersion: number
  pgn: string
  tree: GameTree
  summary: GameSummary | null
}

export async function loadSavedGame(gameId: string): Promise<SavedGame | null> {
  const saved = await getItem<SavedGame>(STORES.GAMES, gameId)
  if (!saved || saved.schemaVersion !== SCHEMA_VERSION) return null
  return saved
}

export async function saveGame(
  gameId: string,
  data: Omit<SavedGame, 'schemaVersion'>
): Promise<void> {
  await setItem<SavedGame>(STORES.GAMES, gameId, { schemaVersion: SCHEMA_VERSION, ...data })
}
```

(`loadGameSummaries` is added in Task 7, on top of this.)

- [ ] **Step 6: Fix `gamePersistence.test.ts`'s direct `setItem` call**

In `src/lib/gamePersistence.test.ts`, update the import and the one direct call:

```typescript
import { setItem, STORES } from './db'
```

```typescript
  it('treats a mismatched schema version as a cache miss', async () => {
    await setItem(STORES.GAMES, 'https://chess.com/game/1', {
      schemaVersion: 0,
      pgn: '1. e4 *',
      tree,
      summary: null,
    })
    expect(await loadSavedGame('https://chess.com/game/1')).toBeNull()
  })
```

- [ ] **Step 7: Run the persistence tests to verify they still pass**

Run: `npx vitest run src/lib/gamePersistence.test.ts`
Expected: PASS (all existing tests)

- [ ] **Step 8: Run the full suite once to catch any other regression**

Run: `npx vitest run`
Expected: PASS (some coachingEngine-adjacent or App tests may currently be red until later
tasks land — if anything outside `db.test.ts`/`gamePersistence.test.ts` fails here, stop and
investigate before continuing; it should not, since Tasks 1-3 already left the suite green)

- [ ] **Step 9: Commit**

```bash
git add src/lib/db.ts src/lib/db.test.ts src/lib/gamePersistence.ts src/lib/gamePersistence.test.ts
git commit -m "refactor: generalize db.ts to support multiple named object stores"
```

---

### Task 5: `countryLookup.ts` — fetch + cache a player's country flag

**Files:**
- Create: `src/lib/countryLookup.ts`
- Create: `src/lib/countryLookup.test.ts`

**Interfaces:**
- Consumes: `getItem`, `setItem`, `STORES` from `./db` (Task 4).
- Produces: `countryCodeToFlag(code: string): string`; `getCountryFlag(username: string):
  Promise<string | null>` — consumed by Task 11's `App.tsx`.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/countryLookup.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { getCountryFlag, countryCodeToFlag } from './countryLookup'

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('countryCodeToFlag', () => {
  it('converts a two-letter ISO code into its flag emoji', () => {
    expect(countryCodeToFlag('SG')).toBe('🇸🇬')
    expect(countryCodeToFlag('us')).toBe('🇺🇸')
  })
})

describe('getCountryFlag', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('fetches the profile, derives the flag from the country URL, and caches it', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch

    const flag = await getCountryFlag('exampleuser')

    expect(flag).toBe('🇸🇬')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not re-fetch on a second call for the same username (cache hit)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch

    await getCountryFlag('exampleuser')
    await getCountryFlag('exampleuser')

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('caches the lookup case-insensitively by username', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch

    await getCountryFlag('ExampleUser')
    await getCountryFlag('exampleuser')

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns null and caches null when the profile fetch fails', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch

    const flag = await getCountryFlag('nobody')
    expect(flag).toBeNull()

    // Second call must not re-fetch, even for a cached failure.
    await getCountryFlag('nobody')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns null when the profile has no country field', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    }) as unknown as typeof fetch

    expect(await getCountryFlag('nobody')).toBeNull()
  })

  it('returns null when fetch itself throws (network failure)', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch

    expect(await getCountryFlag('nobody')).toBeNull()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/countryLookup.test.ts`
Expected: FAIL — `Cannot find module './countryLookup'`

- [ ] **Step 3: Write the implementation**

```typescript
// src/lib/countryLookup.ts
// Chess.com's game-list API doesn't include player country, so it's a
// separate per-player profile lookup — cached forever in IndexedDB (a
// player's country essentially never changes, and this is a personal
// single-user tool), so it costs at most one request per opponent ever seen.
import { getItem, setItem, STORES } from './db'

const PROFILE_BASE_URL = 'https://api.chess.com/pub/player'

/** Converts a two-letter ISO country code into its flag emoji via Unicode regional indicator symbols. */
export function countryCodeToFlag(code: string): string {
  return [...code.toUpperCase()]
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join('')
}

/**
 * The flag emoji for `username`'s country, or null if it's unknown,
 * private, or the lookup failed. A `null` result is cached too, so a
 * player with no country on file isn't re-fetched on every load.
 */
export async function getCountryFlag(username: string): Promise<string | null> {
  const cacheKey = username.toLowerCase()
  const cached = await getItem<string | null>(STORES.COUNTRIES, cacheKey)
  if (cached !== undefined) return cached ? countryCodeToFlag(cached) : null

  let code: string | null = null
  try {
    const response = await fetch(`${PROFILE_BASE_URL}/${encodeURIComponent(username)}`)
    if (response.ok) {
      const data = (await response.json()) as { country?: string }
      code = data.country?.split('/').pop() ?? null
    }
  } catch {
    code = null
  }

  await setItem(STORES.COUNTRIES, cacheKey, code)
  return code ? countryCodeToFlag(code) : null
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/countryLookup.test.ts`
Expected: PASS (7 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/countryLookup.ts src/lib/countryLookup.test.ts
git commit -m "feat: add cached per-player country flag lookup"
```

---

### Task 6: `favorites.ts` — persisted favorite toggle

**Files:**
- Create: `src/lib/favorites.ts`
- Create: `src/lib/favorites.test.ts`

**Interfaces:**
- Consumes: `getItem`, `setItem`, `deleteItem`, `getAllKeys`, `STORES` from `./db` (Task 4).
- Produces: `isFavorite(gameId: string): Promise<boolean>`; `setFavorite(gameId: string, value:
  boolean): Promise<void>`; `getFavoriteIds(): Promise<Set<string>>` — consumed by Task 11's
  `App.tsx`.

- [ ] **Step 1: Write the failing tests**

```typescript
// src/lib/favorites.test.ts
import { describe, it, expect, afterEach } from 'vitest'
import { isFavorite, setFavorite, getFavoriteIds } from './favorites'

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('favorites', () => {
  it('is not a favorite when never set', async () => {
    expect(await isFavorite('https://chess.com/game/1')).toBe(false)
  })

  it('becomes a favorite after setFavorite(id, true)', async () => {
    await setFavorite('https://chess.com/game/1', true)
    expect(await isFavorite('https://chess.com/game/1')).toBe(true)
  })

  it('stops being a favorite after setFavorite(id, false)', async () => {
    await setFavorite('https://chess.com/game/1', true)
    await setFavorite('https://chess.com/game/1', false)
    expect(await isFavorite('https://chess.com/game/1')).toBe(false)
  })

  it('keeps different games independent', async () => {
    await setFavorite('https://chess.com/game/1', true)
    expect(await isFavorite('https://chess.com/game/2')).toBe(false)
  })

  it('getFavoriteIds returns every currently-favorited game id', async () => {
    await setFavorite('https://chess.com/game/1', true)
    await setFavorite('https://chess.com/game/2', true)
    await setFavorite('https://chess.com/game/3', true)
    await setFavorite('https://chess.com/game/2', false) // un-favorited, should be excluded

    const ids = await getFavoriteIds()
    expect(ids).toEqual(new Set(['https://chess.com/game/1', 'https://chess.com/game/3']))
  })

  it('getFavoriteIds returns an empty set when nothing is favorited', async () => {
    expect(await getFavoriteIds()).toEqual(new Set())
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/favorites.test.ts`
Expected: FAIL — `Cannot find module './favorites'`

- [ ] **Step 3: Write the implementation**

```typescript
// src/lib/favorites.ts
import { getItem, setItem, deleteItem, getAllKeys, STORES } from './db'

export async function isFavorite(gameId: string): Promise<boolean> {
  return (await getItem<boolean>(STORES.FAVORITES, gameId)) === true
}

/** Setting `false` removes the entry entirely, so getFavoriteIds only ever lists true favorites. */
export async function setFavorite(gameId: string, value: boolean): Promise<void> {
  if (value) {
    await setItem(STORES.FAVORITES, gameId, true)
  } else {
    await deleteItem(STORES.FAVORITES, gameId)
  }
}

export async function getFavoriteIds(): Promise<Set<string>> {
  const keys = await getAllKeys(STORES.FAVORITES)
  return new Set(keys.map(String))
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/favorites.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/favorites.ts src/lib/favorites.test.ts
git commit -m "feat: add persisted game favorites"
```

---

### Task 7: `gamePersistence.ts` — batch-load cached summaries

**Files:**
- Modify: `src/lib/gamePersistence.ts`
- Modify: `src/lib/gamePersistence.test.ts`

**Interfaces:**
- Consumes: `loadSavedGame(gameId: string): Promise<SavedGame | null>` (existing, same file).
- Produces: `loadGameSummaries(gameIds: string[]): Promise<Record<string, GameSummary | null>>`
  — consumed by Task 11's `App.tsx`.

- [ ] **Step 1: Write the failing test**

Add to `src/lib/gamePersistence.test.ts` (keep the existing tests and imports as they are after
Task 4's edits):

```typescript
describe('loadGameSummaries', () => {
  it('returns null for games that have never been saved', async () => {
    const result = await loadGameSummaries(['https://chess.com/game/1', 'https://chess.com/game/2'])
    expect(result).toEqual({
      'https://chess.com/game/1': null,
      'https://chess.com/game/2': null,
    })
  })

  it("returns each saved game's summary, keyed by game id", async () => {
    const summary = {
      blunders: 1,
      mistakes: 0,
      inaccuracies: 2,
      summaryText: '1 blunder, 2 inaccuracies this game',
      accuracy: { white: 91.2, black: 88.4 },
    }
    await saveGame('https://chess.com/game/1', { pgn: '1. e4 *', tree, summary })

    const result = await loadGameSummaries(['https://chess.com/game/1', 'https://chess.com/game/2'])
    expect(result['https://chess.com/game/1']).toEqual(summary)
    expect(result['https://chess.com/game/2']).toBeNull()
  })
})
```

Add `loadGameSummaries` to the existing import line at the top of the file:

```typescript
import { loadSavedGame, saveGame, loadGameSummaries } from './gamePersistence'
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/gamePersistence.test.ts`
Expected: FAIL — `loadGameSummaries` is not exported

- [ ] **Step 3: Write the implementation**

Append to `src/lib/gamePersistence.ts`:

```typescript
/**
 * Batch-reads each game's cached summary (or null if it's never been
 * analyzed), keyed by game id. Used by the game list to show a real
 * accuracy figure for games that have been opened at least once, and a
 * placeholder for the rest — no eager/bulk analysis involved.
 */
export async function loadGameSummaries(gameIds: string[]): Promise<Record<string, GameSummary | null>> {
  const entries = await Promise.all(
    gameIds.map(async (id): Promise<[string, GameSummary | null]> => {
      const saved = await loadSavedGame(id)
      return [id, saved?.summary ?? null]
    })
  )
  return Object.fromEntries(entries)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/gamePersistence.test.ts`
Expected: PASS (all existing tests plus 2 new ones)

- [ ] **Step 5: Commit**

```bash
git add src/lib/gamePersistence.ts src/lib/gamePersistence.test.ts
git commit -m "feat: batch-load cached game summaries for the game list"
```

---

### Task 8: `gameParser.ts` — cheap move count without a full parse

**Files:**
- Modify: `src/lib/gameParser.ts`
- Modify: `src/lib/gameParser.test.ts`

**Interfaces:**
- Produces: `pgnMoveCount(pgn: string): number` — consumed by Task 10's `GameList.tsx`.

- [ ] **Step 1: Write the failing test**

Add to `src/lib/gameParser.test.ts` (check the existing file for its import line and add to it):

```typescript
describe('pgnMoveCount', () => {
  it('counts the plies in a valid PGN', () => {
    expect(pgnMoveCount('1. e4 e5 2. Nf3 *')).toBe(3)
  })

  it('returns 0 for an unparseable PGN', () => {
    expect(pgnMoveCount('not a pgn')).toBe(0)
  })

  it('returns 0 for a PGN with headers but no moves', () => {
    expect(pgnMoveCount('[Event "Aborted"]\n*')).toBe(0)
  })
})
```

Add `pgnMoveCount` to the existing `import { parseGame } from './gameParser'` line.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/gameParser.test.ts`
Expected: FAIL — `pgnMoveCount` is not exported

- [ ] **Step 3: Write the implementation**

Append to `src/lib/gameParser.ts`:

```typescript
/**
 * Just the move count from a PGN — cheap enough to run per row in the game
 * list without the full per-ply FEN replay `parseGame` does. Returns 0 for
 * anything unparseable, same graceful-degradation contract as `parseGame`.
 */
export function pgnMoveCount(pgn: string): number {
  const chess = new Chess()
  try {
    chess.loadPgn(pgn)
  } catch {
    return 0
  }
  return chess.history().length
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/gameParser.test.ts`
Expected: PASS (all existing tests plus 3 new ones)

- [ ] **Step 5: Commit**

```bash
git add src/lib/gameParser.ts src/lib/gameParser.test.ts
git commit -m "feat: add pgnMoveCount for the game list's moves column"
```

---

### Task 9: `gameResult.ts` — natural-language date formatting

**Files:**
- Modify: `src/lib/gameResult.ts`
- Modify: `src/lib/gameResult.test.ts`

**Interfaces:**
- Produces: `formatGameDate(endTimeSeconds: number): string` — consumed by Task 10's
  `GameList.tsx`.

- [ ] **Step 1: Write the failing test**

Add to `src/lib/gameResult.test.ts` (add `formatGameDate` to the existing import line):

```typescript
describe('formatGameDate', () => {
  it('formats an epoch-seconds timestamp as a natural-language date', () => {
    // Aug 21 2026, 12:00 UTC — noon avoids any local-timezone date-boundary shift.
    const epochSeconds = Date.UTC(2026, 7, 21, 12, 0, 0) / 1000
    expect(formatGameDate(epochSeconds)).toBe('Aug 21, 2026')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/gameResult.test.ts`
Expected: FAIL — `formatGameDate` is not exported

- [ ] **Step 3: Write the implementation**

Append to `src/lib/gameResult.ts`:

```typescript
/** Natural-language date for the game list (e.g. "Aug 21, 2026"), from Chess.com's end_time (epoch seconds). */
export function formatGameDate(endTimeSeconds: number): string {
  return new Date(endTimeSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/gameResult.test.ts`
Expected: PASS (all existing tests plus 1 new one)

- [ ] **Step 5: Commit**

```bash
git add src/lib/gameResult.ts src/lib/gameResult.test.ts
git commit -m "feat: add formatGameDate for the game list's natural-language date"
```

---

### Task 10: Rewrite `GameList.tsx` — two-row cards, accuracy, favorites, review

**Files:**
- Modify: `src/components/GameList.tsx`
- Modify: `src/components/GameList.test.tsx`
- Modify: `src/App.css` (new `.game-card*`/`.favorites-filter` rules)

**Interfaces:**
- Consumes: `formatTimeControl` (Task 2), `computeAccuracy`'s result shape via `GameSummary`
  (Task 3), `pgnMoveCount` (Task 8), `formatGameDate`, `outcomeForPlayer`, `OUTCOME_LABEL` (Task
  9 / existing `gameResult.ts`).
- Produces: new `GameListProps` shape (below) — consumed by Task 11's `App.tsx`.

```typescript
interface GameListProps {
  games: ChesscomGame[]
  username: string
  selectedIndex: number | null
  onSelect: (index: number) => void
  summaries: Record<string, GameSummary | null>
  countryFlags: Record<string, string | null>
  favoriteIds: Set<string>
  onToggleFavorite: (gameId: string) => void
}
```

- [ ] **Step 1: Write the failing tests**

Replace the contents of `src/components/GameList.test.tsx`:

```typescript
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { GameList } from './GameList'
import type { ChesscomGame, GameSummary } from '../types'

function game(overrides: Partial<ChesscomGame> = {}): ChesscomGame {
  return {
    pgn: '1. e4 e5 2. Nf3 *',
    url: 'https://chess.com/game/1',
    end_time: Date.UTC(2026, 7, 21, 12, 0, 0) / 1000,
    time_control: '600',
    white: { username: 'alice', result: 'win', rating: 1200 },
    black: { username: 'bob', result: 'checkmated', rating: 1150 },
    ...overrides,
  }
}

const noSummaries: Record<string, GameSummary | null> = {}
const noFlags: Record<string, string | null> = {}

function baseProps(overrides: Partial<Parameters<typeof GameList>[0]> = {}) {
  return {
    games: [game()],
    username: 'alice',
    selectedIndex: null,
    onSelect: vi.fn(),
    summaries: noSummaries,
    countryFlags: noFlags,
    favoriteIds: new Set<string>(),
    onToggleFavorite: vi.fn(),
    ...overrides,
  }
}

describe('GameList', () => {
  it("shows each player's rating, own outcome, and the move count", () => {
    render(<GameList {...baseProps()} />)

    expect(screen.getByText(/alice \(1200\)/)).toBeTruthy()
    expect(screen.getByText(/bob \(1150\)/)).toBeTruthy()
    expect(screen.getByText('Win')).toBeTruthy() // alice (white) won
    expect(screen.getByText('Loss')).toBeTruthy() // bob (black) lost
    expect(screen.getByText('3')).toBeTruthy() // move count from the PGN
  })

  it('omits the rating parenthetical when a rating is missing', () => {
    render(<GameList {...baseProps({ games: [game({ white: { username: 'alice', result: 'win' } })] })} />)
    expect(screen.getByText(/^alice$/)).toBeTruthy()
  })

  it('shows the time control label and the natural-language date', () => {
    render(<GameList {...baseProps()} />)
    expect(screen.getByText('10 min')).toBeTruthy()
    expect(screen.getByText('Aug 21, 2026')).toBeTruthy()
  })

  it('shows a country flag next to a player when one is provided', () => {
    render(<GameList {...baseProps({ countryFlags: { alice: '🇸🇬' } })} />)
    expect(screen.getByText('🇸🇬')).toBeTruthy()
  })

  it('shows accuracy figures when a summary is available, and "—" when it is not', () => {
    const summary: GameSummary = {
      blunders: 0,
      mistakes: 0,
      inaccuracies: 0,
      summaryText: 'Clean game!',
      accuracy: { white: 94.3, black: 87.1 },
    }
    render(<GameList {...baseProps({ summaries: { 'https://chess.com/game/1': summary } })} />)
    expect(screen.getByText('94.3')).toBeTruthy()
    expect(screen.getByText('87.1')).toBeTruthy()
  })

  it('shows "—" for accuracy when the game has not been analyzed', () => {
    render(<GameList {...baseProps()} />)
    expect(screen.getAllByText('—')).toHaveLength(2) // one per player row
  })

  it('calls onSelect with the game\'s index when the Review button is clicked', () => {
    const onSelect = vi.fn()
    render(<GameList {...baseProps({ onSelect })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    expect(onSelect).toHaveBeenCalledWith(0)
  })

  it('calls onToggleFavorite with the game id when the favorite button is clicked', () => {
    const onToggleFavorite = vi.fn()
    render(<GameList {...baseProps({ onToggleFavorite })} />)
    fireEvent.click(screen.getByRole('button', { name: /favorite/i }))
    expect(onToggleFavorite).toHaveBeenCalledWith('https://chess.com/game/1')
  })

  it('shows a filled favorite button for a favorited game', () => {
    render(<GameList {...baseProps({ favoriteIds: new Set(['https://chess.com/game/1']) })} />)
    expect(screen.getByRole('button', { name: /favorite/i }).getAttribute('aria-pressed')).toBe('true')
  })

  it('filters to favorited games only when the favorites-only toggle is checked', () => {
    const games = [game({ url: 'https://chess.com/game/1' }), game({ url: 'https://chess.com/game/2' })]
    render(<GameList {...baseProps({ games, favoriteIds: new Set(['https://chess.com/game/2']) })} />)

    fireEvent.click(screen.getByRole('checkbox', { name: /favorites only/i }))

    expect(screen.getAllByRole('button', { name: 'Review' })).toHaveLength(1)
  })

  it("preserves each game's original index when selecting from a favorites-filtered list", () => {
    const onSelect = vi.fn()
    const games = [game({ url: 'https://chess.com/game/1' }), game({ url: 'https://chess.com/game/2' })]
    render(
      <GameList {...baseProps({ games, favoriteIds: new Set(['https://chess.com/game/2']), onSelect })} />
    )

    fireEvent.click(screen.getByRole('checkbox', { name: /favorites only/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))

    expect(onSelect).toHaveBeenCalledWith(1) // game/2 is index 1 in the original games array
  })

  it('shows an empty state when there are no games at all', () => {
    render(<GameList {...baseProps({ games: [] })} />)
    expect(screen.getByText('No recent games found.')).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/GameList.test.tsx`
Expected: FAIL — old `GameList` doesn't accept the new props / render the new content

- [ ] **Step 3: Write the implementation**

```typescript
// src/components/GameList.tsx
import { useState } from 'react'
import type { ChesscomGame, GameSummary } from '../types'
import { outcomeForPlayer, OUTCOME_LABEL, formatGameDate } from '../lib/gameResult'
import { formatTimeControl } from '../lib/timeControl'
import { pgnMoveCount } from '../lib/gameParser'

interface GameListProps {
  games: ChesscomGame[]
  username: string
  selectedIndex: number | null
  onSelect: (index: number) => void
  summaries: Record<string, GameSummary | null>
  countryFlags: Record<string, string | null>
  favoriteIds: Set<string>
  onToggleFavorite: (gameId: string) => void
}

function ratingLabel(username: string, rating: number | undefined): string {
  return rating === undefined ? username : `${username} (${rating})`
}

function PlayerRow({
  username,
  rating,
  color,
  game,
  flag,
  accuracy,
}: {
  username: string
  rating: number | undefined
  color: 'white' | 'black'
  game: ChesscomGame
  flag: string | null
  accuracy: number | undefined
}) {
  const outcome = outcomeForPlayer(game, username)
  return (
    <div className="game-card-player">
      <span className={`player-color-swatch player-color-${color}`} aria-hidden="true" />
      {flag && <span>{flag}</span>}
      <span className="game-card-player-name">{ratingLabel(username, rating)}</span>
      {outcome && <span className={`outcome-badge outcome-${outcome}`}>{OUTCOME_LABEL[outcome]}</span>}
      <span className="game-card-accuracy">{accuracy !== undefined ? accuracy : '—'}</span>
    </div>
  )
}

// `username` (the searched player) and `selectedIndex` are part of the
// public props contract (App.tsx passes both, and a future pass may use
// `selectedIndex` to highlight the open game in the list) but aren't
// needed by this component's current rendering — each row shows its OWN
// seat's outcome via `outcomeForPlayer`, not one relative to the searched
// player. Left out of the destructure entirely (rather than destructured
// and unused) since `noUnusedLocals`/`noUnusedParameters` are on.
export function GameList({
  games,
  onSelect,
  summaries,
  countryFlags,
  favoriteIds,
  onToggleFavorite,
}: GameListProps) {
  const [favoritesOnly, setFavoritesOnly] = useState(false)

  if (games.length === 0) {
    return <p className="empty-state">No recent games found.</p>
  }

  const visible = games
    .map((game, index) => ({ game, index }))
    .filter(({ game }) => !favoritesOnly || favoriteIds.has(game.url))

  return (
    <div>
      <label className="favorites-filter">
        <input
          type="checkbox"
          checked={favoritesOnly}
          onChange={(e) => setFavoritesOnly(e.target.checked)}
        />
        Favorites only
      </label>

      {visible.length === 0 ? (
        <p className="empty-state">No favorited games yet.</p>
      ) : (
        <ul className="game-list">
          {visible.map(({ game, index }) => {
            const tc = formatTimeControl(game.time_control)
            const summary = summaries[game.url] ?? null
            const favorited = favoriteIds.has(game.url)
            const moveCount = pgnMoveCount(game.pgn)

            return (
              <li key={game.url} className="game-card">
                <div className="game-card-timecontrol">
                  <span aria-hidden="true">{tc.icon}</span>
                  <span>{tc.label}</span>
                </div>

                <div className="game-card-players">
                  <PlayerRow
                    username={game.white.username}
                    rating={game.white.rating}
                    color="white"
                    game={game}
                    flag={countryFlags[game.white.username.toLowerCase()] ?? null}
                    accuracy={summary?.accuracy.white}
                  />
                  <PlayerRow
                    username={game.black.username}
                    rating={game.black.rating}
                    color="black"
                    game={game}
                    flag={countryFlags[game.black.username.toLowerCase()] ?? null}
                    accuracy={summary?.accuracy.black}
                  />
                </div>

                <div className="game-card-moves">{moveCount}</div>
                <div className="game-card-date">{formatGameDate(game.end_time)}</div>

                <button className="game-card-review" onClick={() => onSelect(index)}>
                  Review
                </button>

                <button
                  className="game-card-favorite"
                  aria-label={favorited ? 'Remove favorite' : 'Add favorite'}
                  aria-pressed={favorited}
                  onClick={() => onToggleFavorite(game.url)}
                >
                  {favorited ? '♥' : '♡'}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
```

Also add to `src/App.css` (near the existing `.game-list`/`.outcome-badge` rules):

```css
.favorites-filter {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.5rem;
  color: var(--color-text-muted);
  font-size: 0.9rem;
}

.game-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.game-card {
  display: grid;
  grid-template-columns: 3.2rem 1fr 3rem 6rem auto auto;
  align-items: center;
  gap: 0.2rem 0.6rem;
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: 0.5rem 0.75rem;
}

.game-card-timecontrol {
  grid-row: 1 / span 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.1rem;
  color: var(--color-text-muted);
  font-size: 0.75rem;
}

.game-card-players {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.game-card-player {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.game-card-player-name {
  font-family: var(--font-serif);
}

.player-color-swatch {
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 2px;
  border: 1px solid var(--color-border);
  flex: 0 0 auto;
}

.player-color-white { background: var(--eval-bar-white); }
.player-color-black { background: var(--eval-bar-black); }

.game-card-accuracy {
  margin-left: auto;
  font-weight: 600;
  color: var(--color-text-muted);
}

.game-card-moves {
  grid-row: 1 / span 2;
  text-align: center;
  color: var(--color-text-muted);
}

.game-card-date {
  grid-row: 1 / span 2;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.game-card-review {
  grid-row: 1 / span 2;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  padding: 0.4rem 0.8rem;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  color: var(--color-accent-text);
}

.game-card-review:hover {
  background: var(--color-accent);
  color: var(--color-accent-contrast);
}

.game-card-favorite {
  grid-row: 1 / span 2;
  font: inherit;
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;
  background: transparent;
  border: none;
  color: var(--color-accent);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/GameList.test.tsx`
Expected: PASS (all 12 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/GameList.tsx src/components/GameList.test.tsx src/App.css
git commit -m "feat: redesign GameList into two-row cards with accuracy, flags, favorites"
```

---

### Task 11: Wire favorites/country/summaries data into `App.tsx`

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`

**Interfaces:**
- Consumes: `getFavoriteIds`, `setFavorite` (Task 6); `getCountryFlag` (Task 5);
  `loadGameSummaries` (Task 7); `GameList`'s new props (Task 10).

- [ ] **Step 1: Update `App.test.tsx` to stub the country-lookup `fetch` call**

`App.tsx` will now trigger `getCountryFlag` (which calls global `fetch`) as soon as a games list
loads. None of the existing tests mock `fetch` (they mock `fetchRecentGames` directly, so
`chesscomApi.ts`'s own `fetch` call never runs) — add a top-level stub so `countryLookup.ts`'s
`fetch` call resolves immediately and deterministically instead of hitting the network. At the
top of `src/App.test.tsx`, alongside the existing `vi.mock` calls, add:

```typescript
beforeEach(() => {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch
})
```

(Place this as a top-level `beforeEach`, not nested in one `describe` block, so it applies to
every test in the file. If the file has no top-level `beforeEach` yet, add one right after the
`vi.mock` calls, before the first `describe`.)

- [ ] **Step 2: Run the existing App tests to confirm they still pass with the stub in place**

Run: `npx vitest run src/App.test.tsx`
Expected: PASS (unchanged — this step only adds the stub, `App.tsx` itself isn't modified yet)

- [ ] **Step 3: Add a test for favorites round-tripping through the UI**

Add a new describe block to `src/App.test.tsx`:

```typescript
describe('App — favorites', () => {
  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/favorites')])
  })

  it('toggling the favorite button in the game list persists across a re-render', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))

    const favoriteButton = await screen.findByRole('button', { name: 'Add favorite' })
    fireEvent.click(favoriteButton)

    expect(await screen.findByRole('button', { name: 'Remove favorite' })).toBeTruthy()
  })
})
```

- [ ] **Step 4: Run to verify the new test fails**

Run: `npx vitest run src/App.test.tsx`
Expected: FAIL — `GameList` isn't wired with favorites props yet, so no "Add favorite" button
exists (or `App.tsx` doesn't compile against `GameList`'s new required props)

- [ ] **Step 5: Wire the new state, effects, and props into `App.tsx`**

Add to the import list at the top of `src/App.tsx`:

```typescript
import { getCountryFlag } from './lib/countryLookup'
import { getFavoriteIds, setFavorite } from './lib/favorites'
import { loadSavedGame, saveGame, loadGameSummaries } from './lib/gamePersistence'
import type { ChesscomGame, GameTree, GameSummary, AnalysisProgress, MoveNode } from './types'
```

(`loadGameSummaries` added to the existing `gamePersistence` import; `GameSummary` was already
imported.)

Add new state, alongside the existing `useState` calls:

```typescript
  const [gameSummaries, setGameSummaries] = useState<Record<string, GameSummary | null>>({})
  const [countryFlags, setCountryFlags] = useState<Record<string, string | null>>({})
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set())
```

Add a new effect that loads summaries/favorites/flags whenever the games list changes (place it
near the other `useEffect`s, after the games-fetching logic):

```typescript
  useEffect(() => {
    if (games.length === 0) return
    let cancelled = false

    void loadGameSummaries(games.map((g) => g.url)).then((result) => {
      if (!cancelled) setGameSummaries(result)
    })

    void getFavoriteIds().then((ids) => {
      if (!cancelled) setFavoriteIds(ids)
    })

    const usernames = new Set<string>()
    games.forEach((g) => {
      usernames.add(g.white.username.toLowerCase())
      usernames.add(g.black.username.toLowerCase())
    })
    usernames.forEach((u) => {
      void getCountryFlag(u).then((flag) => {
        if (!cancelled) setCountryFlags((prev) => ({ ...prev, [u]: flag }))
      })
    })

    return () => {
      cancelled = true
    }
  }, [games])
```

Add a `toggleFavorite` handler, near `selectGame`/`goBackToList`:

```typescript
  async function toggleFavorite(gameId: string) {
    const next = !favoriteIds.has(gameId)
    await setFavorite(gameId, next)
    setFavoriteIds((prev) => {
      const copy = new Set(prev)
      if (next) copy.add(gameId)
      else copy.delete(gameId)
      return copy
    })
  }
```

Update the game-loading effect so a freshly-analyzed (or freshly cache-hit) game's summary is
reflected immediately, without waiting for the list-level effect above to re-run (it only fires
when the `games` array reference changes, not on every individual game open). In the existing
`useEffect` that loads/analyzes a selected game, right after `setSummary(saved.summary)` in the
cache-hit branch:

```typescript
      if (saved) {
        setTree(saved.tree)
        setCurrentNodeId(saved.tree.rootId)
        setSummary(saved.summary)
        setGameSummaries((prev) => ({ ...prev, [game.url]: saved.summary }))
        return
      }
```

And right after `setSummary(s)` in the fresh-analysis branch:

```typescript
        setTree(analyzedTree)
        setSummary(s)
        setGameSummaries((prev) => ({ ...prev, [game.url]: s }))
        void saveGame(game.url, { pgn: game.pgn, tree: analyzedTree, summary: s })
```

Finally, update the `<GameList>` element itself:

```tsx
        <GameList
          games={games}
          username={username}
          selectedIndex={selectedIndex}
          onSelect={selectGame}
          summaries={gameSummaries}
          countryFlags={countryFlags}
          favoriteIds={favoriteIds}
          onToggleFavorite={toggleFavorite}
        />
```

- [ ] **Step 6: Run the App tests to verify they pass**

Run: `npx vitest run src/App.test.tsx`
Expected: PASS (all existing tests, plus the new favorites test)

- [ ] **Step 7: Typecheck**

Run: `npx tsc -b --noEmit`
Expected: no errors

- [ ] **Step 8: Run the full test suite**

Run: `npx vitest run`
Expected: PASS (every test file)

- [ ] **Step 9: Commit**

```bash
git add src/App.tsx src/App.test.tsx
git commit -m "feat: wire favorites, country flags, and cached summaries into the game list"
```

---

### Task 12: Manual verification, backlog update, and final check

**Files:**
- Modify: `docs/backlog.md`

- [ ] **Step 1: Manual browser check**

Run `npm run dev`, open the app, search a real Chess.com username, and confirm in the browser:
- The game list shows two-row cards with flags (where available), ratings, per-seat outcome
  badges, time control, move count, and a natural-language date.
- Accuracy shows "—" for games not yet opened, and real numbers for a game after opening and
  fully analyzing it (then going back to the list).
- Clicking "Review" (and clicking the row) opens that game.
- Clicking the heart toggles favorite state and survives navigating back to the list.
- Checking "Favorites only" filters the list correctly, and Review still opens the right game
  from the filtered view.
- Check both light and dark theme (`prefers-color-scheme`) — cards use the existing tokens
  correctly in both.

- [ ] **Step 2: Full verification sweep**

Run: `npx vitest run && npx tsc -b --noEmit && npm run build`
Expected: all tests pass, no type errors, build succeeds

- [ ] **Step 3: Update the backlog**

This feature grew out of conversation rather than an existing backlog entry, so add a new "Done"
section entry (insert it right after the `## Done` heading in `docs/backlog.md`, above the
existing entries) rather than moving an "Open" item:

```markdown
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
cream/coral/serif tokens throughout, not Chess.com's own dark table look.
- Plan: `docs/superpowers/plans/2026-09-14-game-list-redesign.md`
- **Area:** game list UI / data layer (`src/components/GameList.tsx`, `src/lib/timeControl.ts`,
  `src/lib/accuracy.ts`, `src/lib/countryLookup.ts`, `src/lib/favorites.ts`, `src/lib/db.ts`,
  `src/lib/gamePersistence.ts`, `src/lib/gameParser.ts`, `src/lib/gameResult.ts`, `src/App.tsx`)
```

- [ ] **Step 4: Commit**

```bash
git add docs/backlog.md
git commit -m "docs: log game list redesign in backlog"
```
