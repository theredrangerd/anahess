# Variation Exploration + Local Persistence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user play off-mainline moves on the board (recorded as a variation tree, not
discarded), and persist analyzed games + their variations to IndexedDB so reopening a game
skips re-running Stockfish and restores any exploration.

**Architecture:** A new pure `gameTree` module replaces the flat move-list model with a
node-tree model (mainline + branches). A new pure `chessMove` module validates/applies a single
from/to move against a FEN using chess.js. A thin `db` wrapper around native IndexedDB, plus a
`gamePersistence` module on top of it, save/load a whole analyzed game (tree + summary) keyed by
the game's Chess.com URL. `App.tsx` is rewired from ply-index state to node-id state, checking
persistence before running Stockfish. `Board.tsx` gains interactive move input. `MoveList.tsx`
renders the tree recursively (mainline + nested variations). `moveNavigation.ts`'s arrow-key
helper is adapted from flat-ply clamping to tree-node stepping.

**Tech Stack:** React 18 + TypeScript + Vite + Vitest, chess.js 1.0.0-beta.5, react-chessboard
^3.2.0, native browser IndexedDB (+ `fake-indexeddb` as a dev-only test dependency — no new
runtime dependency).

**Spec:** `docs/superpowers/specs/2026-09-12-variation-persistence.md`

## Global Constraints

- No new runtime dependency for storage — hand-rolled IndexedDB wrapper, not a library.
- `fake-indexeddb` is a devDependency only (test-time IndexedDB polyfill for jsdom).
- Auto-promote to queen on the board; no underpromotion UI.
- Only mainline nodes get `eval`/`coached` data attached — variation moves are unevaluated in
  this pass.
- `schemaVersion` mismatch on a loaded saved game = treat as cache miss (re-analyze), not a
  migration.
- Every new pure logic module (`gameTree.ts`, `chessMove.ts`, `db.ts`, `gamePersistence.ts`,
  the rewritten `moveNavigation.ts`) is written test-first, following this repo's existing
  convention of pure/tested `src/lib/*.ts` modules wired into thin, untested component glue.

---

### Task 1: IndexedDB test support (`fake-indexeddb`)

**Files:**
- Modify: `package.json` (add devDependency)
- Modify: `vite.config.ts`
- Create: `src/test/setupIndexedDb.ts`

**Interfaces:**
- Produces: a global `indexedDB` available in every Vitest test (jsdom doesn't implement it
  natively), so Task 2's `db.ts` can be tested without any per-test setup.

- [x] **Step 1: Install `fake-indexeddb` as a dev dependency**

```bash
npm install --save-dev fake-indexeddb
```

- [x] **Step 2: Create the setup file**

```ts
// src/test/setupIndexedDb.ts
import 'fake-indexeddb/auto'
```

- [x] **Step 3: Wire it into Vitest**

Modify `vite.config.ts`:

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setupIndexedDb.ts'],
  },
})
```

- [x] **Step 4: Verify existing tests still pass**

Run: `npm test`
Expected: all existing test files still pass (this step only adds a global, it changes no
existing behavior).

- [x] **Step 5: Commit**

```bash
git add package.json package-lock.json vite.config.ts src/test/setupIndexedDb.ts
git commit -m "test: polyfill IndexedDB in Vitest via fake-indexeddb"
```

---

### Task 2: `src/lib/db.ts` — minimal IndexedDB wrapper

**Files:**
- Create: `src/lib/db.ts`
- Test: `src/lib/db.test.ts`

**Interfaces:**
- Consumes: the global `indexedDB` (real in the browser, polyfilled in tests by Task 1).
- Produces: `getItem<T>(key: string): Promise<T | undefined>`,
  `setItem<T>(key: string, value: T): Promise<void>`,
  `deleteItem(key: string): Promise<void>` — used by Task 5's `gamePersistence.ts`.

- [x] **Step 1: Write the failing tests**

```ts
// src/lib/db.test.ts
import { describe, it, expect, afterEach } from 'vitest'
import { getItem, setItem, deleteItem } from './db'

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('db', () => {
  it('returns undefined for a key that was never set', async () => {
    expect(await getItem('missing')).toBeUndefined()
  })

  it('stores and retrieves a value by key', async () => {
    await setItem('game-1', { pgn: '1. e4 e5 *' })
    expect(await getItem('game-1')).toEqual({ pgn: '1. e4 e5 *' })
  })

  it('overwrites an existing value for the same key', async () => {
    await setItem('game-1', { pgn: 'first' })
    await setItem('game-1', { pgn: 'second' })
    expect(await getItem('game-1')).toEqual({ pgn: 'second' })
  })

  it('deletes a value by key', async () => {
    await setItem('game-1', { pgn: '1. e4 e5 *' })
    await deleteItem('game-1')
    expect(await getItem('game-1')).toBeUndefined()
  })

  it('keeps values under different keys independent', async () => {
    await setItem('game-1', { pgn: 'one' })
    await setItem('game-2', { pgn: 'two' })
    expect(await getItem('game-1')).toEqual({ pgn: 'one' })
    expect(await getItem('game-2')).toEqual({ pgn: 'two' })
  })
})
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/db.test.ts`
Expected: FAIL — `Failed to resolve import "./db"` (module doesn't exist yet).

- [x] **Step 3: Write the implementation**

```ts
// src/lib/db.ts
// Minimal promise-based wrapper around the browser's native IndexedDB —
// just enough for gamePersistence.ts to get/set/delete a value by key in
// a single object store. No library dependency; IndexedDB's callback API
// is small enough to wrap directly. Each call opens its own connection
// and closes it once the transaction completes, rather than keeping a
// connection open — simpler than pooling, and avoids leaving a dangling
// connection that would block a later `deleteDatabase` (e.g. in tests).

const DB_NAME = 'anahess'
const DB_VERSION = 1
const STORE_NAME = 'games'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode)
      const request = run(tx.objectStore(STORE_NAME))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export function getItem<T>(key: string): Promise<T | undefined> {
  return withStore('readonly', (store) => store.get(key))
}

export function setItem<T>(key: string, value: T): Promise<void> {
  return withStore('readwrite', (store) => store.put(value, key)).then(() => undefined)
}

export function deleteItem(key: string): Promise<void> {
  return withStore('readwrite', (store) => store.delete(key)).then(() => undefined)
}
```

(Note: an earlier draft of this wrapper left the IndexedDB connection open after each call.
That's harmless in the browser, but it makes `indexedDB.deleteDatabase()` hang forever in
tests — it blocks until every connection to that database closes. The version above closes
the connection once each transaction completes, which is both simpler and test-friendly.)

- [x] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/lib/db.test.ts`
Expected: PASS (5 tests)

- [x] **Step 5: Commit**

```bash
git add src/lib/db.ts src/lib/db.test.ts
git commit -m "feat: add minimal IndexedDB get/set/delete wrapper"
```

---

### Task 3: `src/lib/chessMove.ts` — validate/apply a single move

**Files:**
- Create: `src/lib/chessMove.ts`
- Test: `src/lib/chessMove.test.ts`

**Interfaces:**
- Consumes: `Chess` from `chess.js` (already a project dependency).
- Produces: `tryMove(fen: string, from: string, to: string): { san: string; fen: string } | null`
  — used by `App.tsx` (Task 8) to handle board drag-and-drop.

- [x] **Step 1: Write the failing tests**

```ts
// src/lib/chessMove.test.ts
import { describe, it, expect } from 'vitest'
import { tryMove } from './chessMove'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('tryMove', () => {
  it('returns the resulting SAN and FEN for a legal move', () => {
    const result = tryMove(START_FEN, 'e2', 'e4')
    expect(result).not.toBeNull()
    expect(result?.san).toBe('e4')
    expect(result?.fen).toContain(' b ') // side to move flips to Black
  })

  it('returns null for an illegal move', () => {
    expect(tryMove(START_FEN, 'e2', 'e5')).toBeNull()
  })

  it('returns null for a move from an empty square', () => {
    expect(tryMove(START_FEN, 'e4', 'e5')).toBeNull()
  })

  it('auto-promotes a pawn reaching the last rank to a queen', () => {
    // Black king on b1 (not on a8's rank/file/diagonal) so promoting doesn't
    // also deliver check, keeping the expected SAN free of a trailing "+".
    const fen = '8/P7/8/8/8/8/8/1k2K3 w - - 0 1'
    const result = tryMove(fen, 'a7', 'a8')
    expect(result?.san).toBe('a8=Q')
  })
})
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/chessMove.test.ts`
Expected: FAIL — `Failed to resolve import "./chessMove"`

- [x] **Step 3: Write the implementation**

```ts
// src/lib/chessMove.ts
import { Chess } from 'chess.js'

export interface MoveAttempt {
  san: string
  fen: string
}

/**
 * Attempts a from/to move (as produced by the interactive board's
 * drag-and-drop) against the given FEN. Returns the resulting SAN + FEN
 * on success, or null if the move is illegal. Always promotes to queen —
 * the board doesn't offer an underpromotion choice.
 */
export function tryMove(fen: string, from: string, to: string): MoveAttempt | null {
  const chess = new Chess(fen)
  try {
    const move = chess.move({ from, to, promotion: 'q' })
    return { san: move.san, fen: chess.fen() }
  } catch {
    return null
  }
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/lib/chessMove.test.ts`
Expected: PASS (4 tests)

- [x] **Step 5: Commit**

```bash
git add src/lib/chessMove.ts src/lib/chessMove.test.ts
git commit -m "feat: add tryMove for validating board drag-and-drop moves"
```

---

### Task 4: Move-tree data model (`GameTree`/`MoveNode` types + `src/lib/gameTree.ts`)

**Files:**
- Modify: `src/types.ts` (add `MoveNode`, `GameTree`, `MoveCoaching` types)
- Create: `src/lib/gameTree.ts`
- Test: `src/lib/gameTree.test.ts`

**Interfaces:**
- Consumes: `EvalResult`, `MoveTag` from `src/types.ts`.
- Produces: `STARTING_FEN`, `createTreeFromMainline(moves, fenAtPly): GameTree`,
  `addMove(tree, parentId, san, fen): { tree: GameTree; nodeId: string }`,
  `getPath(tree, nodeId): MoveNode[]`, `getMainlinePath(tree): MoveNode[]`,
  `attachEval(tree, nodeId, evalResult): GameTree`,
  `attachCoaching(tree, nodeId, coaching): GameTree` — all used by `App.tsx` (Task 8) and
  `MoveList.tsx` (Task 9).

- [x] **Step 1: Add the tree types to `src/types.ts`**

Add after the existing `EvalResult`/`MoveTag`/`CoachedMove` definitions:

```ts
export interface MoveCoaching {
  tag: MoveTag
  explanation: string
}

export interface MoveNode {
  id: string
  parentId: string | null
  /** null only for the root node — no move led to the starting position. */
  san: string | null
  /** Position AFTER this node's move (root: the starting position). */
  fen: string
  /** True for nodes on the game's actually-played line. */
  isMainline: boolean
  /** More than one child here means this node is a branch point. */
  childIds: string[]
  /** Set only for mainline nodes, once Stockfish has analyzed the game. */
  eval?: EvalResult
  /** Set only for mainline nodes, once Stockfish has analyzed the game. */
  coached?: MoveCoaching
}

export interface GameTree {
  rootId: string
  nodes: Record<string, MoveNode>
}
```

- [x] **Step 2: Write the failing tests**

```ts
// src/lib/gameTree.test.ts
import { describe, it, expect } from 'vitest'
import {
  STARTING_FEN,
  createTreeFromMainline,
  addMove,
  getPath,
  getMainlinePath,
  attachEval,
  attachCoaching,
} from './gameTree'

const FEN_AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_AFTER_E4_C5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'

describe('createTreeFromMainline', () => {
  it('builds a root node plus one mainline node per move', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    expect(Object.keys(tree.nodes)).toHaveLength(3)
    expect(tree.nodes[tree.rootId].fen).toBe(STARTING_FEN)
    expect(tree.nodes[tree.rootId].san).toBeNull()
  })

  it('marks every mainline node as isMainline and chains them by parentId/childIds', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    expect(mainline.map((n) => n.san)).toEqual(['e4', 'e5'])
    expect(mainline.every((n) => n.isMainline)).toBe(true)
    expect(mainline[0].parentId).toBe(tree.rootId)
    expect(mainline[1].parentId).toBe(mainline[0].id)
  })
})

describe('addMove', () => {
  it('adds a new non-mainline child under the given parent', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const { tree: next, nodeId } = addMove(tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)

    expect(next.nodes[nodeId].san).toBe('c5')
    expect(next.nodes[nodeId].isMainline).toBe(false)
    expect(next.nodes[mainline[0].id].childIds).toContain(nodeId)
    expect(next.nodes[mainline[0].id].childIds).toContain(mainline[1].id)
  })

  it('reuses an existing child instead of duplicating it when replayed', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const first = addMove(tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)
    const second = addMove(first.tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)

    expect(second.nodeId).toBe(first.nodeId)
    expect(Object.keys(second.tree.nodes)).toHaveLength(Object.keys(first.tree.nodes).length)
  })

  it('does not mutate the tree passed in', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const before = Object.keys(tree.nodes).length
    addMove(tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)
    expect(Object.keys(tree.nodes)).toHaveLength(before)
  })
})

describe('getPath', () => {
  it('returns nodes from the root up to and including the given node', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const path = getPath(tree, mainline[1].id)
    expect(path.map((n) => n.san)).toEqual([null, 'e4', 'e5'])
  })
})

describe('attachEval and attachCoaching', () => {
  it('sets eval and coaching on the given node without touching others', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const evalResult = { evalCp: 20, bestMove: 'e4' }
    const withEval = attachEval(tree, mainline[0].id, evalResult)
    const withCoaching = attachCoaching(withEval, mainline[0].id, {
      tag: 'best' as const,
      explanation: '',
    })

    expect(withCoaching.nodes[mainline[0].id].eval).toEqual(evalResult)
    expect(withCoaching.nodes[mainline[0].id].coached).toEqual({ tag: 'best', explanation: '' })
    expect(withCoaching.nodes[mainline[1].id].eval).toBeUndefined()
  })
})
```

- [x] **Step 3: Run tests to verify they fail**

Run: `npm test -- src/lib/gameTree.test.ts`
Expected: FAIL — `Failed to resolve import "./gameTree"`

- [x] **Step 4: Write the implementation**

```ts
// src/lib/gameTree.ts
// A tree of played moves: the mainline (the game as actually played) plus
// any variations explored off it. Root represents the starting position.
// All functions are pure — they return a new tree rather than mutating
// the one passed in, so callers (App.tsx) can treat trees as immutable
// React state.
import type { EvalResult, GameTree, MoveCoaching, MoveNode } from '../types'

export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

function nextNodeId(tree: GameTree): string {
  // Nodes are never removed, so the current count is always a fresh id.
  return `n${Object.keys(tree.nodes).length}`
}

/** Builds the initial (all-mainline) tree from a parsed game's flat move/FEN arrays. */
export function createTreeFromMainline(moves: string[], fenAtPly: string[]): GameTree {
  const root: MoveNode = {
    id: 'n0',
    parentId: null,
    san: null,
    fen: STARTING_FEN,
    isMainline: true,
    childIds: [],
  }
  const tree: GameTree = { rootId: root.id, nodes: { [root.id]: root } }

  let parentId = root.id
  moves.forEach((san, i) => {
    const id = `n${i + 1}`
    const node: MoveNode = {
      id,
      parentId,
      san,
      fen: fenAtPly[i],
      isMainline: true,
      childIds: [],
    }
    tree.nodes[id] = node
    tree.nodes[parentId].childIds = [...tree.nodes[parentId].childIds, id]
    parentId = id
  })

  return tree
}

/**
 * Plays `san` from `parentId`. If a child with that SAN already exists
 * (she replayed a line she already explored), it's reused rather than
 * duplicated. Returns a new tree plus the id of the resulting node.
 */
export function addMove(
  tree: GameTree,
  parentId: string,
  san: string,
  fen: string
): { tree: GameTree; nodeId: string } {
  const parent = tree.nodes[parentId]
  const existing = parent.childIds.find((id) => tree.nodes[id].san === san)
  if (existing) {
    return { tree, nodeId: existing }
  }

  const id = nextNodeId(tree)
  const node: MoveNode = { id, parentId, san, fen, isMainline: false, childIds: [] }
  const nextTree: GameTree = {
    rootId: tree.rootId,
    nodes: {
      ...tree.nodes,
      [id]: node,
      [parentId]: { ...parent, childIds: [...parent.childIds, id] },
    },
  }
  return { tree: nextTree, nodeId: id }
}

/** Nodes from the root up to and including `nodeId`, in order. */
export function getPath(tree: GameTree, nodeId: string): MoveNode[] {
  const path: MoveNode[] = []
  let current: string | null = nodeId
  while (current) {
    const node: MoveNode = tree.nodes[current]
    path.unshift(node)
    current = node.parentId
  }
  return path
}

/** The mainline nodes in order, excluding the root (i.e. one per played move). */
export function getMainlinePath(tree: GameTree): MoveNode[] {
  const path: MoveNode[] = []
  let node = tree.nodes[tree.rootId]
  for (;;) {
    const nextId: string | undefined = node.childIds.find((id) => tree.nodes[id].isMainline)
    if (!nextId) break
    node = tree.nodes[nextId]
    path.push(node)
  }
  return path
}

function updateNode(tree: GameTree, nodeId: string, patch: Partial<MoveNode>): GameTree {
  return {
    rootId: tree.rootId,
    nodes: { ...tree.nodes, [nodeId]: { ...tree.nodes[nodeId], ...patch } },
  }
}

export function attachEval(tree: GameTree, nodeId: string, evalResult: EvalResult): GameTree {
  return updateNode(tree, nodeId, { eval: evalResult })
}

export function attachCoaching(tree: GameTree, nodeId: string, coached: MoveCoaching): GameTree {
  return updateNode(tree, nodeId, { coached })
}
```

- [x] **Step 5: Run tests to verify they pass**

Run: `npm test -- src/lib/gameTree.test.ts`
Expected: PASS (7 tests)

- [x] **Step 6: Commit**

```bash
git add src/types.ts src/lib/gameTree.ts src/lib/gameTree.test.ts
git commit -m "feat: add move-tree data model for game variations"
```

---

### Task 5: `src/lib/gamePersistence.ts` — save/load an analyzed game

**Files:**
- Create: `src/lib/gamePersistence.ts`
- Test: `src/lib/gamePersistence.test.ts`

**Interfaces:**
- Consumes: `getItem`/`setItem` from `./db` (Task 2), `GameTree`/`GameSummary` from
  `../types`.
- Produces: `SavedGame` type, `loadSavedGame(gameId): Promise<SavedGame | null>`,
  `saveGame(gameId, data): Promise<void>` — used by `App.tsx` (Task 8).

- [x] **Step 1: Write the failing tests**

```ts
// src/lib/gamePersistence.test.ts
import { describe, it, expect, afterEach } from 'vitest'
import { loadSavedGame, saveGame } from './gamePersistence'
import { setItem } from './db'
import type { GameTree } from '../types'

const tree: GameTree = {
  rootId: 'n0',
  nodes: {
    n0: { id: 'n0', parentId: null, san: null, fen: 'start', isMainline: true, childIds: [] },
  },
}

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('gamePersistence', () => {
  it('returns null when nothing has been saved for this game', async () => {
    expect(await loadSavedGame('https://chess.com/game/1')).toBeNull()
  })

  it('round-trips a saved game', async () => {
    await saveGame('https://chess.com/game/1', { pgn: '1. e4 *', tree, summary: null })
    const loaded = await loadSavedGame('https://chess.com/game/1')
    expect(loaded).toEqual({
      schemaVersion: 1,
      pgn: '1. e4 *',
      tree,
      summary: null,
    })
  })

  it('treats a mismatched schema version as a cache miss', async () => {
    await setItem('https://chess.com/game/1', {
      schemaVersion: 0,
      pgn: '1. e4 *',
      tree,
      summary: null,
    })
    expect(await loadSavedGame('https://chess.com/game/1')).toBeNull()
  })

  it('keeps different games under different keys independent', async () => {
    await saveGame('https://chess.com/game/1', { pgn: 'one', tree, summary: null })
    await saveGame('https://chess.com/game/2', { pgn: 'two', tree, summary: null })
    expect((await loadSavedGame('https://chess.com/game/1'))?.pgn).toBe('one')
    expect((await loadSavedGame('https://chess.com/game/2'))?.pgn).toBe('two')
  })
})
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/gamePersistence.test.ts`
Expected: FAIL — `Failed to resolve import "./gamePersistence"`

- [x] **Step 3: Write the implementation**

```ts
// src/lib/gamePersistence.ts
// Saves/loads a fully-analyzed game (mainline + coaching + any explored
// variations) to IndexedDB, keyed by the game's Chess.com URL. A schema
// version mismatch is treated as a cache miss rather than migrated — the
// caller's fallback is always "just re-analyze," which is cheap enough
// for a single-user local cache to not need real migrations.
import { getItem, setItem } from './db'
import type { GameSummary, GameTree } from '../types'

const SCHEMA_VERSION = 1

export interface SavedGame {
  schemaVersion: number
  pgn: string
  tree: GameTree
  summary: GameSummary | null
}

export async function loadSavedGame(gameId: string): Promise<SavedGame | null> {
  const saved = await getItem<SavedGame>(gameId)
  if (!saved || saved.schemaVersion !== SCHEMA_VERSION) return null
  return saved
}

export async function saveGame(
  gameId: string,
  data: Omit<SavedGame, 'schemaVersion'>
): Promise<void> {
  await setItem<SavedGame>(gameId, { schemaVersion: SCHEMA_VERSION, ...data })
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/lib/gamePersistence.test.ts`
Expected: PASS (4 tests)

- [x] **Step 5: Commit**

```bash
git add src/lib/gamePersistence.ts src/lib/gamePersistence.test.ts
git commit -m "feat: add IndexedDB-backed save/load for analyzed games"
```

---

### Task 6: `moveNavigation.ts` — adapt arrow keys from ply-index to tree-node stepping

**Files:**
- Modify: `src/lib/moveNavigation.ts`
- Modify: `src/lib/moveNavigation.test.ts`

**Interfaces:**
- Consumes: `GameTree` from `../types`.
- Produces: `nextNodeForKey(key, tree, currentNodeId): string | null` (replaces
  `nextPlyForKey`) — used by `App.tsx` (Task 8). `isEditableTarget` is unchanged.

- [x] **Step 1: Replace the ply-based tests with node-based ones**

```ts
// src/lib/moveNavigation.test.ts
import { describe, it, expect } from 'vitest'
import { isEditableTarget, nextNodeForKey } from './moveNavigation'
import { createTreeFromMainline, addMove, getMainlinePath } from './gameTree'

const FEN_1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_2 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_AFTER_C5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'

describe('nextNodeForKey', () => {
  it('moves to the child node on ArrowRight', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowRight', tree, tree.rootId)).toBe(mainline[0].id)
  })

  it('moves to the parent node on ArrowLeft', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowLeft', tree, mainline[0].id)).toBe(tree.rootId)
  })

  it('stays put on ArrowLeft at the root', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    expect(nextNodeForKey('ArrowLeft', tree, tree.rootId)).toBe(tree.rootId)
  })

  it('stays put on ArrowRight at the end of the line', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowRight', tree, mainline[0].id)).toBe(mainline[0].id)
  })

  it('follows the first child, even into a variation, on ArrowRight', () => {
    let tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    const variation = addMove(tree, mainline[0].id, 'c5', FEN_AFTER_C5)
    tree = variation.tree
    // The mainline move (e5) was added first, so it's still childIds[0].
    expect(nextNodeForKey('ArrowRight', tree, mainline[0].id)).toBe(mainline[1].id)
  })

  it('returns null for keys other than the arrow keys', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    expect(nextNodeForKey('a', tree, tree.rootId)).toBeNull()
  })
})

describe('isEditableTarget', () => {
  it('returns true for an input element', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true)
  })

  it('returns true for a textarea element', () => {
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true)
  })

  it('returns true for a contenteditable element', () => {
    const div = document.createElement('div')
    div.setAttribute('contenteditable', 'true')
    expect(isEditableTarget(div)).toBe(true)
  })

  it('returns false for a plain element', () => {
    expect(isEditableTarget(document.createElement('div'))).toBe(false)
  })

  it('returns false for null', () => {
    expect(isEditableTarget(null)).toBe(false)
  })
})
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/moveNavigation.test.ts`
Expected: FAIL — `nextNodeForKey is not exported`

- [x] **Step 3: Replace `nextPlyForKey` with `nextNodeForKey`**

```ts
// src/lib/moveNavigation.ts
// Pure helpers for arrow-key move navigation, kept separate from the
// keydown-listener wiring in App.tsx so the logic itself is unit-testable.
import type { GameTree } from '../types'

/**
 * True when `target` is something the user is typing into, so a global
 * arrow-key listener should back off and let the browser handle the key
 * normally (e.g. moving the cursor in the username field).
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable || target.getAttribute('contenteditable') === 'true'
}

/**
 * Given a keyboard event's `key`, returns the node id to navigate to, or
 * null if the key isn't one we handle. `ArrowRight` descends via the
 * current node's first child (stays put if there isn't one); `ArrowLeft`
 * goes to the parent (stays put at the root).
 *
 * Known limitation: if the current node is a branch point, "first child"
 * is always whichever child was created earliest — the mainline
 * continuation, unless a variation reuses an even earlier slot. Arrowing
 * back out of a variation and then forward again lands on the mainline,
 * not back inside that variation; click the variation's move in the move
 * list to jump straight back into it.
 */
export function nextNodeForKey(key: string, tree: GameTree, currentNodeId: string): string | null {
  const node = tree.nodes[currentNodeId]
  if (key === 'ArrowRight') return node.childIds[0] ?? currentNodeId
  if (key === 'ArrowLeft') return node.parentId ?? currentNodeId
  return null
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/lib/moveNavigation.test.ts`
Expected: PASS (11 tests)

- [x] **Step 5: Commit**

```bash
git add src/lib/moveNavigation.ts src/lib/moveNavigation.test.ts
git commit -m "refactor: adapt arrow-key navigation from ply-index to tree-node stepping"
```

---

### Task 7: `Board.tsx` — interactive move input

**Files:**
- Modify: `src/components/Board.tsx`

**Interfaces:**
- Consumes: nothing new (react-chessboard is already a dependency).
- Produces: `Board` now takes `interactive: boolean` and
  `onMoveAttempt: (from: string, to: string) => boolean` props — used by `App.tsx` (Task 8).

This is a small, purely presentational change with no new pure logic to unit test — `Board.tsx`
has never had its own test file (it's a thin wrapper around `react-chessboard`); move
validation itself is already covered by `chessMove.test.ts` (Task 3). Verify this task by
running the app (see Task 8's manual verification) once move handling is wired up.

- [x] **Step 1: Add interactive props to `Board`**

```tsx
// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'

interface BoardProps {
  fen: string
  interactive: boolean
  onMoveAttempt: (from: string, to: string) => boolean
}

export function Board({ fen, interactive, onMoveAttempt }: BoardProps) {
  return (
    <div className="board-wrapper">
      <Chessboard
        position={fen}
        arePiecesDraggable={interactive}
        autoPromoteToQueen
        onPieceDrop={(from, to) => onMoveAttempt(from, to)}
      />
    </div>
  )
}
```

- [x] **Step 2: Run the typechecker**

Run: `npx tsc -b`
Expected: fails here, because `App.tsx` (not yet updated) still calls `<Board fen={...} />`
without the new required props. This is expected at this point in the plan — Task 8 fixes
`App.tsx`'s call site. Confirm the *only* error reported is the missing-props error on the
`<Board>` usage in `App.tsx`.

- [x] **Step 3: Commit**

```bash
git add src/components/Board.tsx
git commit -m "feat: make the board interactive (drag-and-drop move input)"
```

---

### Task 8: `App.tsx` — rewire to the tree model + persistence

**Files:**
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `createTreeFromMainline`, `addMove`, `getMainlinePath`, `attachEval`,
  `attachCoaching`, `STARTING_FEN` from `./lib/gameTree`; `tryMove` from `./lib/chessMove`;
  `loadSavedGame`, `saveGame` from `./lib/gamePersistence`; `nextNodeForKey` from
  `./lib/moveNavigation`; updated `Board` props from Task 7.
- Produces: `App` now renders `MoveList`/`CoachingPanel` from tree state — Task 9 updates
  `MoveList` to match this new prop shape (`tree`, `currentNodeId`, `onSelectNode`).

No new pure logic lives in `App.tsx` itself (it's glue, per this repo's existing convention —
see `App.tsx`'s current lack of its own test file), so this task is verified by the
typechecker and by Task 10's manual pass, not new unit tests.

- [x] **Step 1: Replace ply-index state with tree-node state and rewire the analysis effect**

Replace the full contents of `src/App.tsx` with:

```tsx
// src/App.tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { parseGame } from './lib/gameParser'
import { coachGame } from './lib/coachingEngine'
import { StockfishEngine } from './lib/stockfishEngine'
import { isMobile, analysisDepthFor } from './lib/mobile'
import { isEditableTarget, nextNodeForKey } from './lib/moveNavigation'
import { describeTermination } from './lib/gameResult'
import {
  STARTING_FEN,
  addMove,
  attachCoaching,
  attachEval,
  createTreeFromMainline,
  getMainlinePath,
} from './lib/gameTree'
import { tryMove } from './lib/chessMove'
import { loadSavedGame, saveGame } from './lib/gamePersistence'
import { UsernameForm } from './components/UsernameForm'
import { GameList } from './components/GameList'
import { Board } from './components/Board'
import { MoveList } from './components/MoveList'
import { CoachingPanel } from './components/CoachingPanel'
import type { ChesscomGame, GameTree, GameSummary, AnalysisProgress } from './types'

const USERNAME_STORAGE_KEY = 'anahess.username'

type FetchState = 'idle' | 'loading' | 'error' | 'loaded'

export default function App() {
  const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_STORAGE_KEY) ?? '')
  const [fetchState, setFetchState] = useState<FetchState>('idle')
  const [games, setGames] = useState<ChesscomGame[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [tree, setTree] = useState<GameTree | null>(null)
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null)
  const [summary, setSummary] = useState<GameSummary | null>(null)
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null)
  const [engineUnavailable, setEngineUnavailable] = useState(false)
  const [parseError, setParseError] = useState(false)

  const treeRef = useRef<GameTree | null>(null)
  useEffect(() => {
    treeRef.current = tree
  }, [tree])

  useEffect(() => {
    navigator.storage?.persist?.().catch(() => {})
  }, [])

  async function handleUsernameSubmit(name: string) {
    localStorage.setItem(USERNAME_STORAGE_KEY, name)
    setUsername(name)
    setFetchState('loading')
    setSelectedIndex(null)
    setTree(null)
    setParseError(false)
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
    let cancelled = false
    let engine: StockfishEngine | null = null
    const game = games[selectedIndex]

    setTree(null)
    setCurrentNodeId(null)
    setSummary(null)
    setAnalysisProgress(null)
    setEngineUnavailable(false)
    setParseError(false)

    async function run() {
      const saved = await loadSavedGame(game.url)
      if (cancelled) return

      if (saved) {
        setTree(saved.tree)
        setCurrentNodeId(saved.tree.rootId)
        setSummary(saved.summary)
        return
      }

      const parsed = parseGame(game.pgn)
      if (!parsed) {
        setParseError(true)
        return
      }

      const initialTree = createTreeFromMainline(parsed.moves, parsed.fenAtPly)
      setTree(initialTree)
      setCurrentNodeId(initialTree.rootId)

      engine = new StockfishEngine()
      engine.onProgress((progress) => {
        if (cancelled) return
        setAnalysisProgress(progress)
      })
      const depth = analysisDepthFor(isMobile())

      try {
        const results = await engine.analyzeGame(parsed.fenAtPly, depth)
        if (cancelled) return
        const { coachedMoves, summary: s } = coachGame(parsed.moves, results)
        const mainline = getMainlinePath(initialTree)
        let analyzedTree = initialTree
        mainline.forEach((node, i) => {
          analyzedTree = attachEval(analyzedTree, node.id, results[i])
          analyzedTree = attachCoaching(analyzedTree, node.id, {
            tag: coachedMoves[i].tag,
            explanation: coachedMoves[i].explanation,
          })
        })
        setTree(analyzedTree)
        setSummary(s)
        void saveGame(game.url, { pgn: game.pgn, tree: analyzedTree, summary: s })
      } catch {
        if (!cancelled) setEngineUnavailable(true)
      } finally {
        engine?.terminate()
      }
    }

    run()

    return () => {
      cancelled = true
      engine?.terminate()
    }
  }, [selectedIndex, games])

  useEffect(() => {
    if (selectedIndex === null) return

    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return
      const currentTree = treeRef.current
      if (!currentTree) return
      setCurrentNodeId((prev) => {
        if (!prev) return prev
        const next = nextNodeForKey(event.key, currentTree, prev)
        if (next === null) return prev
        event.preventDefault()
        return next
      })
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedIndex])

  function handleMoveAttempt(from: string, to: string): boolean {
    if (!tree || !currentNodeId || selectedIndex === null) return false
    const currentFen = tree.nodes[currentNodeId].fen
    const attempt = tryMove(currentFen, from, to)
    if (!attempt) return false

    const { tree: nextTree, nodeId } = addMove(tree, currentNodeId, attempt.san, attempt.fen)
    setTree(nextTree)
    setCurrentNodeId(nodeId)
    void saveGame(games[selectedIndex].url, { pgn: games[selectedIndex].pgn, tree: nextTree, summary })
    return true
  }

  const currentFen = useMemo(() => {
    if (!tree || !currentNodeId) return STARTING_FEN
    return tree.nodes[currentNodeId].fen
  }, [tree, currentNodeId])

  const currentCoaching = tree && currentNodeId ? tree.nodes[currentNodeId].coached ?? null : null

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
        <GameList games={games} username={username} selectedIndex={selectedIndex} onSelect={setSelectedIndex} />
      )}

      {parseError && (
        <p className="error">
          This game couldn't be loaded — it may have been aborted or is in an unsupported format.
        </p>
      )}

      {tree && currentNodeId && (
        <>
          {selectedIndex !== null && (
            <p className="game-termination">{describeTermination(games[selectedIndex])}</p>
          )}
          <div className="game-view">
            <Board fen={currentFen} interactive onMoveAttempt={handleMoveAttempt} />
            <div className="side-panels">
              <MoveList tree={tree} currentNodeId={currentNodeId} onSelectNode={setCurrentNodeId} />
              <CoachingPanel
                summary={summary}
                currentMoveTag={currentCoaching}
                analysisProgress={analysisProgress}
                engineUnavailable={engineUnavailable}
              />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
```

- [x] **Step 2: Update `CoachingPanel`'s prop type**

Modify `src/components/CoachingPanel.tsx` — change the `currentMoveTag` prop's type from
`CoachedMove | null` to `MoveCoaching | null` (it never used `CoachedMove.ply`, only
`.tag`/`.explanation`):

```tsx
// src/components/CoachingPanel.tsx
import type { GameSummary, MoveCoaching, AnalysisProgress } from '../types'

interface CoachingPanelProps {
  summary: GameSummary | null
  currentMoveTag: MoveCoaching | null
  analysisProgress: AnalysisProgress | null
  engineUnavailable: boolean
}
```

(The rest of `CoachingPanel.tsx` is unchanged — it only reads `.tag`/`.explanation`, which
`MoveCoaching` still has.)

- [x] **Step 3: Run the typechecker**

Run: `npx tsc -b`
Expected: errors only inside `src/components/MoveList.tsx` (it still expects the old
`moves`/`coachedMoves`/`currentPly`/`onSelectPly` props) — Task 9 fixes that. If any other file
errors, stop and fix it before proceeding.

- [x] **Step 4: Commit**

```bash
git add src/App.tsx src/components/CoachingPanel.tsx
git commit -m "feat: rewire App to the tree model and IndexedDB persistence"
```

---

### Task 9: `MoveList.tsx` — render the tree (mainline + nested variations)

**Files:**
- Modify: `src/components/MoveList.tsx`
- Test: `src/components/MoveList.test.tsx`
- Modify: `src/App.css`

**Interfaces:**
- Consumes: `GameTree`, `getPath` from `./lib/gameTree` (for move-number/color formatting),
  types from `../types`.
- Produces: `MoveList` now takes `tree: GameTree`, `currentNodeId: string`,
  `onSelectNode: (nodeId: string) => void` (matches Task 8's `App.tsx` usage).

Unlike `Board.tsx`, this component does need its own test: `renderLine`'s recursive-with-a-
mutating-loop-variable shape is exactly the pattern that produces stale-closure bugs (every
button's `onClick` capturing the *same* loop-level binding instead of its own iteration's
value), and that class of bug renders as "clicking a move silently does nothing useful" — no
thrown error, nothing the typechecker catches — so a real click test earns its keep here.

- [x] **Step 1: Write the failing test**

```tsx
// src/components/MoveList.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MoveList } from './MoveList'
import { createTreeFromMainline } from '../lib/gameTree'

const FEN_1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_2 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'

describe('MoveList', () => {
  it('calls onSelectNode with the id of the move that was actually clicked', () => {
    const tree = createTreeFromMainline(['e4', 'e5', 'Nf3'], [FEN_1, FEN_2, FEN_3])
    const mainline = ['n1', 'n2', 'n3'] // ids assigned in tree-build order, see gameTree.ts
    const onSelectNode = vi.fn()

    render(<MoveList tree={tree} currentNodeId={tree.rootId} onSelectNode={onSelectNode} />)

    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[0])

    fireEvent.click(screen.getByRole('button', { name: 'e5' }))
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[1])

    fireEvent.click(screen.getByRole('button', { name: '2. Nf3' }))
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[2])
  })
})
```

(`@testing-library/user-event` isn't installed in this project — `fireEvent` from
`@testing-library/react`, which is already a dependency, is enough for a plain click.)

- [x] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/components/MoveList.test.tsx`
Expected: FAIL — every assertion receives `undefined` instead of the expected node id. This is
the stale-closure bug described above, caught live: `renderLine`'s `while (nodeId)` loop
reassigns the single `nodeId` binding as it walks the line, and each button's
`onClick={() => onSelectNode(nodeId!)}` closes over that *same* binding — so by the time a
click actually happens, every handler sees the loop's final (post-loop, `undefined`) value,
not the id from its own iteration.

- [ ] **Step 3: Rewrite `MoveList` to walk the tree recursively, capturing a per-iteration id**

```tsx
// src/components/MoveList.tsx
import type { ReactElement } from 'react'
import type { GameTree, MoveNode } from '../types'
import { getPath } from '../lib/gameTree'

interface MoveListProps {
  tree: GameTree
  currentNodeId: string
  onSelectNode: (nodeId: string) => void
}

const TAG_CLASS: Record<string, string> = {
  blunder: 'tag-blunder',
  mistake: 'tag-mistake',
  inaccuracy: 'tag-inaccuracy',
  good: 'tag-good',
  best: 'tag-best',
  book: 'tag-book',
}

function renderLine(
  tree: GameTree,
  startNodeId: string,
  currentNodeId: string,
  onSelectNode: (nodeId: string) => void
): ReactElement[] {
  const items: ReactElement[] = []
  let nodeId: string | undefined = startNodeId

  while (nodeId) {
    // `nodeId` is one shared binding mutated across loop iterations (it's
    // reassigned below to descend the line), so an onClick closing over it
    // directly would see whatever it's mutated to by click time — the
    // final, post-loop value, the same for every button. Capture a
    // per-iteration constant instead.
    const currentIterationNodeId = nodeId
    const node: MoveNode = tree.nodes[currentIterationNodeId]

    if (node.san !== null) {
      // depth-from-root (root is ply 0) drives "N. " numbering and White/Black turn.
      const ply = getPath(tree, currentIterationNodeId).length - 1
      const isWhite = ply % 2 === 1
      const moveNumber = Math.ceil(ply / 2)
      const tag = node.coached?.tag

      items.push(
        <li key={currentIterationNodeId}>
          <button
            className={`${currentIterationNodeId === currentNodeId ? 'current' : ''} ${tag ? TAG_CLASS[tag] : ''}`}
            onClick={() => onSelectNode(currentIterationNodeId)}
          >
            {isWhite ? `${moveNumber}. ` : ''}
            {node.san}
          </button>
        </li>
      )
    }

    const mainChildId = node.childIds.find((id) => tree.nodes[id].isMainline)
    const variationChildIds = node.childIds.filter((id) => id !== mainChildId)

    for (const variationRootId of variationChildIds) {
      items.push(
        <li key={`variation-${variationRootId}`} className="variation">
          <ol className="move-list variation-line">
            {renderLine(tree, variationRootId, currentNodeId, onSelectNode)}
          </ol>
        </li>
      )
    }

    nodeId = mainChildId
  }

  return items
}

export function MoveList({ tree, currentNodeId, onSelectNode }: MoveListProps) {
  return <ol className="move-list">{renderLine(tree, tree.rootId, currentNodeId, onSelectNode)}</ol>
}
```

- [x] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/components/MoveList.test.tsx`
Expected: PASS (1 test)

- [x] **Step 5: Add a style for nested variation lines**

Add to `src/App.css`, near the existing `.move-list`/`.game-list` rules:

```css
.variation {
  list-style: none;
  width: 100%;
}

.variation-line {
  margin: 0.15rem 0 0.15rem 1rem;
  padding-left: 0.5rem;
  border-left: 2px solid rgba(0, 0, 0, 0.15);
  max-height: none;
}
```

- [x] **Step 6: Run the typechecker and full test suite**

Run: `npx tsc -b && npm test`
Expected: `tsc -b` reports no errors; all tests pass.

- [x] **Step 7: Commit**

```bash
git add src/components/MoveList.tsx src/components/MoveList.test.tsx src/App.css
git commit -m "feat: render the move tree with nested variations in MoveList"
```

---

### Task 10: Manual verification pass + backlog update

**Files:**
- Modify: `docs/backlog.md`

- [x] **Step 1: Run the full automated check**

Run: `npm test && npx tsc -b && npm run build`
Expected: all tests pass, typecheck is clean, build succeeds. Delete the `dist/` build output
afterward (`rm -rf dist`) — it's a build artifact, not something to commit.

- [x] **Step 2: Manually verify against a real game (dev server + browser)**

Run: `npm run dev`, open the app, load a real username's games, select a game, and check:
- The board accepts drag-and-drop moves once a game is loaded.
- Playing a move that matches the game's actual next move does *not* create a duplicate branch
  in the move list (it's recognized as the existing mainline continuation).
- Playing a different, legal move creates a visibly nested variation under the move it branched
  from, and clicking it switches the board to that line.
- Arrow keys still step through the mainline when not inside a variation.
- Reloading the page and reselecting the *same* game loads instantly (no "Analyzing move X/Y…"
  progress message) and the variation played earlier is still there in the move list.
- Selecting a *different, never-opened* game still goes through normal Stockfish analysis.

- [x] **Step 3: Update the backlog**

Move backlog item "No variation exploration from a saved game" from `## Open` /
`### Needs fix` to `## Done` in `docs/backlog.md`, following the file's existing convention
(see the other `## Done` entries for the expected format — a short description of what
shipped, plus the commit it landed in). Renumber any remaining `#### N.` items in `## Open` so
they stay sequential, same as was done in the previous backlog update.

- [x] **Step 4: Commit**

```bash
git add docs/backlog.md
git commit -m "docs: move variation-exploration backlog item to Done"
```
