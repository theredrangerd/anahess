import { describe, it, expect, afterEach } from 'vitest'
import { loadSavedGame, saveGame, loadGameSummaries } from './gamePersistence'
import { setItem, STORES } from './db'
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
      schemaVersion: 5,
      pgn: '1. e4 *',
      tree,
      summary: null,
    })
  })

  it('treats a mismatched schema version as a cache miss', async () => {
    await setItem(STORES.GAMES, 'https://chess.com/game/1', {
      schemaVersion: 0,
      pgn: '1. e4 *',
      tree,
      summary: null,
    })
    expect(await loadSavedGame('https://chess.com/game/1')).toBeNull()
  })

  it('re-analyzes a game saved under the old analysis (schema 2: depth 12, centipawn tags)', async () => {
    // Its tags were computed by the old rules (e.g. a forced rook loss tagged a blunder),
    // so serving it from the cache would keep showing them.
    await setItem(STORES.GAMES, 'https://chess.com/game/1', {
      schemaVersion: 2,
      pgn: '1. e4 *',
      tree,
      summary: null,
    })
    expect(await loadSavedGame('https://chess.com/game/1')).toBeNull()
  })

  it('treats a pre-branch cached game (schema 1, no accuracy on its summary) as a cache miss rather than crashing', async () => {
    // Regression test: schema 1 predates `accuracy` being a required field
    // on GameSummary. A game saved under the old schema is missing it
    // entirely — bumping SCHEMA_VERSION must make loadSavedGame treat this
    // as unanalyzed (forcing re-analysis) instead of returning a summary
    // that crashes GameList's `summary.accuracy.white` read.
    await setItem(STORES.GAMES, 'https://chess.com/game/1', {
      schemaVersion: 1,
      pgn: '1. e4 *',
      tree,
      summary: {
        blunders: 1,
        mistakes: 0,
        inaccuracies: 2,
        summaryText: '1 blunder, 2 inaccuracies this game',
        // no `accuracy` field — matches what schema-1 caches actually contain
      },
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
