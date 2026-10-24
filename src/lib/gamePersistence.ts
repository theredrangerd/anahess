// src/lib/gamePersistence.ts
// Saves/loads a fully-analyzed game (mainline + coaching + any explored
// variations) to IndexedDB, keyed by the game's Chess.com URL. A schema
// version mismatch is treated as a cache miss rather than migrated — the
// caller's fallback is always "just re-analyze," which is cheap enough
// for a single-user local cache to not need real migrations.
import { getItem, setItem, STORES } from './db'
import type { GameSummary, GameTree } from '../types'

// Bump whenever analysis or move tagging changes in a way that makes saved
// results wrong — a mismatch re-analyzes the game. 3: depth 16, win%-based
// tags, checkmate scoring, engine lines (EvalResult.pv) needed for hung-
// material checks. 4: coaching stores mateLine / bestMateLine (the moves of
// a forced mate), which older saves lack. 5: those lines are kept only when
// they actually end in checkmate — v4 saves can hold truncated ones.
const SCHEMA_VERSION = 5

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
