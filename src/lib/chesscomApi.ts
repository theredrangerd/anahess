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
