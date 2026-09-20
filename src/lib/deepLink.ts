// Supports the "Review on Anahess" Chrome extension's handoff: it opens
// Anahess with ?chesscomUser=<username>&gameId=<id> in the URL, and these
// helpers turn that into "auto-run the existing username fetch, then
// auto-select the matching game" — see docs/superpowers/specs/
// 2026-09-18-chesscom-review-extension-design.md.
import type { ChesscomGame } from '../types'

export interface DeepLinkParams {
  chesscomUser: string
  gameId: string
}

/** Reads chesscomUser/gameId from a `location.search`-style string. Both must be present and non-empty. */
export function parseDeepLinkParams(search: string): DeepLinkParams | null {
  const params = new URLSearchParams(search)
  const chesscomUser = params.get('chesscomUser')
  const gameId = params.get('gameId')
  if (!chesscomUser || !gameId) return null
  return { chesscomUser, gameId }
}

// Matches the trailing numeric ID off a Chess.com game URL, e.g.
// "https://www.chess.com/game/live/123456789012" or ".../game/daily/809900100",
// with or without a trailing query string.
const GAME_ID_PATTERN = /\/game\/(?:live|daily)\/(\d+)(?:\?.*)?$/

/** Extracts the numeric game ID from a Chess.com game URL, or null if the URL doesn't match that shape. */
export function extractGameId(gameUrl: string): string | null {
  const match = gameUrl.match(GAME_ID_PATTERN)
  return match ? match[1] : null
}

/** Finds the game in `games` whose Chess.com URL contains `gameId`, or null if none match. */
export function findGameById(games: ChesscomGame[], gameId: string): ChesscomGame | null {
  return games.find((g) => extractGameId(g.url) === gameId) ?? null
}
