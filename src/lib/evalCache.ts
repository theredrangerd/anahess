// src/lib/evalCache.ts
// Remembers engine evals across searches and sessions, so re-opening a game
// (or one sharing its opening), revisiting a variation, or the deep pass
// re-reaching a position already searched skips the engine entirely. An
// in-memory Map answers repeat lookups within a session; IndexedDB (see
// db.ts) keeps results between sessions.
//
// Safe to serve a cached result in place of a search: every search starts
// from a cleared hash table (see stockfishEngine.ts's runEvaluateFen), so
// a fixed-depth search of a position always gives the same result.
import { getItem, setItem, STORES } from './db'
import type { EvalResult } from '../types'

/**
 * Bump whenever what a search stores changes (parseUciLines' fields, PV
 * length, score normalization...) — older entries then simply stop
 * matching instead of being served with stale or missing fields.
 */
const CACHE_VERSION = 1

/** Most-recent entries kept in memory; IndexedDB still has the rest. */
const MEMORY_LIMIT = 5000

/**
 * How long a persistent read may take before it counts as a miss. A cache
 * is only worth it if it's faster than searching, and an IndexedDB open can
 * hang indefinitely (e.g. blocked by another tab) — a search must never
 * wait on that.
 */
export const CACHE_READ_TIMEOUT_MS = 1500
const TIMED_OUT = Symbol('timed out')

/** Resolves `promise`'s value, or `undefined` once `ms` pass first. Never rejects. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(undefined)
      }
    )
  })
}

/**
 * Only the first four FEN fields (placement, side to move, castling, en
 * passant) go into the key — the halfmove clock and fullmove number are
 * dropped, so the same position reached by a different move order or on
 * a different move number shares one entry. They barely affect the eval:
 * only the 50-move rule reads the halfmove clock, and only when it's close
 * to running out, a negligible case for game review.
 */
export function evalCacheKey(fen: string, depth: number): string {
  const position = fen.trim().split(/\s+/).slice(0, 4).join(' ')
  return `v${CACHE_VERSION}|${position}|${depth}`
}

/** The persistent layer behind the in-memory one. Injectable so tests can use a plain Map. */
export interface EvalStore {
  get(key: string): Promise<EvalResult | undefined>
  set(key: string, value: EvalResult): Promise<void>
}

export interface EvalCache {
  /** Resolves undefined on a miss — and on any storage failure, never rejecting. */
  get(fen: string, depth: number): Promise<EvalResult | undefined>
  /** Fire-and-forget: a failed write just means a later miss. */
  set(fen: string, depth: number, result: EvalResult): void
}

function looksLikeEvalResult(value: unknown): value is EvalResult {
  const v = value as EvalResult | undefined
  return typeof v === 'object' && v !== null && typeof v.evalCp === 'number' && typeof v.bestMove === 'string'
}

export function createEvalCache(store: EvalStore | null): EvalCache {
  const memory = new Map<string, EvalResult>()
  // Once the store fails (IndexedDB unavailable — private mode, blocked
  // storage — or a broken database), stop calling it: every lookup would
  // otherwise pay for another failed open. The memory layer keeps working.
  let storeUsable = store !== null

  function remember(key: string, value: EvalResult) {
    // Re-inserting moves the key to the end, so the Map's insertion order
    // doubles as least-recently-used order for the eviction below.
    memory.delete(key)
    memory.set(key, value)
    if (memory.size > MEMORY_LIMIT) {
      const oldest = memory.keys().next().value
      if (oldest !== undefined) memory.delete(oldest)
    }
  }

  return {
    async get(fen, depth) {
      const key = evalCacheKey(fen, depth)
      const hit = memory.get(key)
      if (hit) {
        remember(key, hit)
        return hit
      }
      if (!store || !storeUsable) return undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      const timedOut = new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), CACHE_READ_TIMEOUT_MS)
      })
      try {
        const stored = await Promise.race([store.get(key), timedOut])
        if (stored === TIMED_OUT) {
          // A store that hangs once will most likely keep hanging.
          storeUsable = false
          return undefined
        }
        if (!looksLikeEvalResult(stored)) return undefined
        remember(key, stored)
        return stored
      } catch {
        storeUsable = false
        return undefined
      } finally {
        clearTimeout(timer)
      }
    },
    set(fen, depth, result) {
      const key = evalCacheKey(fen, depth)
      remember(key, result)
      if (!store || !storeUsable) return
      try {
        store.set(key, result).catch(() => {
          storeUsable = false
        })
      } catch {
        storeUsable = false
      }
    },
  }
}

const indexedDbEvalStore: EvalStore = {
  get: (key) => getItem<EvalResult>(STORES.EVALS, key),
  set: (key, value) => setItem(STORES.EVALS, key, value),
}

/** The app-wide cache StockfishEngine uses by default. */
export const evalCache: EvalCache = createEvalCache(indexedDbEvalStore)
