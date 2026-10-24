import { describe, it, expect, afterEach, vi } from 'vitest'
import { getItem, setItem, deleteItem, getAllKeys, STORES } from './db'

function deleteDb(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

afterEach(deleteDb)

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

  it('fails fast instead of hanging when an older connection blocks the upgrade', async () => {
    // An old tab's v2 connection, which (like old code) doesn't close on versionchange.
    const old = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('anahess', 2)
      req.onupgradeneeded = () => {
        for (const name of ['games', 'countries', 'favorites']) req.result.createObjectStore(name)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      await expect(getItem(STORES.GAMES, 'game-1')).rejects.toThrow(/blocked/)
    } finally {
      old.close()
    }
    // Once the old tab lets go, storage works again.
    await setItem(STORES.EVALS, 'k', 1)
    expect(await getItem(STORES.EVALS, 'k')).toBe(1)
  })

  it('adds the evals store when upgrading from a v2 database, keeping its saved games', async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('anahess', 2)
      req.onupgradeneeded = () => {
        for (const name of ['games', 'countries', 'favorites']) req.result.createObjectStore(name)
        req.transaction!.objectStore('games').put({ pgn: 'kept' }, 'game-1')
      }
      req.onsuccess = () => {
        req.result.close()
        resolve()
      }
      req.onerror = () => reject(req.error)
    })

    expect(await getItem(STORES.GAMES, 'game-1')).toEqual({ pgn: 'kept' })
    await setItem(STORES.EVALS, 'some-fen|16', { evalCp: 12, bestMove: 'e4' })
    expect(await getItem(STORES.EVALS, 'some-fen|16')).toEqual({ evalCp: 12, bestMove: 'e4' })
  })

  it('opens one connection and reuses it across calls', async () => {
    // Start from no connection: deleting the database makes the shared one close itself.
    await deleteDb()
    const open = vi.spyOn(indexedDB, 'open')
    try {
      await setItem(STORES.GAMES, 'a', 1)
      await setItem(STORES.EVALS, 'b', 2)
      await Promise.all([getItem(STORES.GAMES, 'a'), getItem(STORES.EVALS, 'b'), getAllKeys(STORES.GAMES)])
      expect(open).toHaveBeenCalledTimes(1)
    } finally {
      open.mockRestore()
    }
  })

  it('does not block deleteDatabase, and reconnects afterwards', async () => {
    await setItem(STORES.GAMES, 'game-1', { pgn: 'x' })
    // Would hang forever if the shared connection stayed open.
    await deleteDb()
    expect(await getItem(STORES.GAMES, 'game-1')).toBeUndefined()
    await setItem(STORES.GAMES, 'game-2', { pgn: 'y' })
    expect(await getItem(STORES.GAMES, 'game-2')).toEqual({ pgn: 'y' })
  })

  it('lets another connection upgrade the database', async () => {
    await setItem(STORES.GAMES, 'game-1', { pgn: 'x' })
    const upgraded = await new Promise<number>((resolve, reject) => {
      const req = indexedDB.open('anahess', 4)
      req.onsuccess = () => {
        const version = req.result.version
        req.result.close()
        resolve(version)
      }
      req.onerror = () => reject(req.error)
      req.onblocked = () => reject(new Error('upgrade was blocked by the shared connection'))
    })
    expect(upgraded).toBe(4)
  })

  it('forgets a failed open and tries again on the next call', async () => {
    await deleteDb()
    const open = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('storage unavailable')
    })
    try {
      await expect(getItem(STORES.GAMES, 'k')).rejects.toThrow('storage unavailable')
      await setItem(STORES.GAMES, 'k', 1)
      expect(await getItem(STORES.GAMES, 'k')).toBe(1)
    } finally {
      open.mockRestore()
    }
  })
})
