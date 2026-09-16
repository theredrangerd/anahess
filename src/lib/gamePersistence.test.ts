import { describe, it, expect, afterEach } from 'vitest'
import { loadSavedGame, saveGame } from './gamePersistence'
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
      schemaVersion: 1,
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

  it('keeps different games under different keys independent', async () => {
    await saveGame('https://chess.com/game/1', { pgn: 'one', tree, summary: null })
    await saveGame('https://chess.com/game/2', { pgn: 'two', tree, summary: null })
    expect((await loadSavedGame('https://chess.com/game/1'))?.pgn).toBe('one')
    expect((await loadSavedGame('https://chess.com/game/2'))?.pgn).toBe('two')
  })
})
