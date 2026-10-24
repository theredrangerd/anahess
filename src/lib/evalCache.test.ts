import { describe, it, expect, vi, afterEach } from 'vitest'
import { createEvalCache, evalCacheKey, evalCache, CACHE_READ_TIMEOUT_MS, type EvalStore } from './evalCache'
import { getItem, STORES } from './db'
import type { EvalResult } from '../types'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const RESULT: EvalResult = { evalCp: 20, bestMove: 'e4', secondBestEvalCp: 15, pv: ['e2e4'] }

function mapStore(): EvalStore & { data: Map<string, EvalResult> } {
  const data = new Map<string, EvalResult>()
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, value)
    },
  }
}

describe('evalCacheKey', () => {
  it('ignores the halfmove clock and fullmove number', () => {
    const later = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 4 3'
    expect(evalCacheKey(later, 16)).toBe(evalCacheKey(START, 16))
  })

  it('tells apart side to move, castling rights, en passant and depth', () => {
    const key = evalCacheKey(START, 16)
    expect(evalCacheKey(START.replace(' w ', ' b '), 16)).not.toBe(key)
    expect(evalCacheKey(START.replace('KQkq', 'Kkq'), 16)).not.toBe(key)
    expect(evalCacheKey(START.replace(' - ', ' e3 '), 16)).not.toBe(key)
    expect(evalCacheKey(START, 10)).not.toBe(key)
  })
})

describe('createEvalCache', () => {
  it('misses for a position never stored, then hits once it is', async () => {
    const cache = createEvalCache(mapStore())
    expect(await cache.get(START, 16)).toBeUndefined()
    cache.set(START, 16, RESULT)
    expect(await cache.get(START, 16)).toEqual(RESULT)
  })

  it('keeps a shallow result from answering a deeper lookup', async () => {
    const cache = createEvalCache(mapStore())
    cache.set(START, 10, RESULT)
    expect(await cache.get(START, 16)).toBeUndefined()
  })

  it('reads through to the persistent store, e.g. a result saved in an earlier session', async () => {
    const store = mapStore()
    store.data.set(evalCacheKey(START, 16), RESULT)
    const cache = createEvalCache(store)
    expect(await cache.get(START, 16)).toEqual(RESULT)
  })

  it('writes through to the persistent store', async () => {
    const store = mapStore()
    createEvalCache(store).set(START, 16, RESULT)
    await Promise.resolve()
    expect(store.data.get(evalCacheKey(START, 16))).toEqual(RESULT)
  })

  it('ignores a malformed stored entry rather than serving it', async () => {
    const store = mapStore()
    store.data.set(evalCacheKey(START, 16), { nope: true } as unknown as EvalResult)
    expect(await createEvalCache(store).get(START, 16)).toBeUndefined()
  })

  it('falls back to memory only, without rejecting, when the store fails', async () => {
    const get = vi.fn().mockRejectedValue(new Error('IndexedDB unavailable'))
    const set = vi.fn().mockRejectedValue(new Error('IndexedDB unavailable'))
    const cache = createEvalCache({ get, set })

    expect(await cache.get(START, 16)).toBeUndefined()
    cache.set(START, 16, RESULT)
    expect(await cache.get(START, 16)).toEqual(RESULT)
    // Stops hammering a store that's already failed.
    expect(await cache.get(START, 10)).toBeUndefined()
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('works with no persistent store at all', async () => {
    const cache = createEvalCache(null)
    cache.set(START, 16, RESULT)
    expect(await cache.get(START, 16)).toEqual(RESULT)
  })
})

describe('evalCache (IndexedDB-backed)', () => {
  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase('anahess')
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  })

  it('persists results into the evals store', async () => {
    evalCache.set(START, 12, RESULT)
    // What a later session (empty memory layer, same database) reads back.
    await vi.waitFor(async () => {
      expect(await getItem(STORES.EVALS, evalCacheKey(START, 12))).toEqual(RESULT)
    })
  })
})

describe('createEvalCache with a hanging store', () => {
  it('treats a read that never finishes as a miss, and stops using that store', async () => {
    vi.useFakeTimers()
    try {
      const get = vi.fn(() => new Promise<EvalResult | undefined>(() => {}))
      const cache = createEvalCache({ get, set: async () => {} })
      const pending = cache.get(START, 16)
      await vi.advanceTimersByTimeAsync(CACHE_READ_TIMEOUT_MS)
      expect(await pending).toBeUndefined()
      expect(await cache.get(START, 10)).toBeUndefined()
      expect(get).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
