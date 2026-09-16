// src/lib/gameResult.ts
// Chess.com's per-player `result` field doubles as both an outcome (win/
// loss/draw) and a termination reason (checkmate, resignation, timeout,
// etc.) — this module decodes that field for display, without needing the
// PGN at all.
import type { ChesscomGame } from '../types'

export type GameOutcome = 'win' | 'loss' | 'draw'

export const OUTCOME_LABEL: Record<GameOutcome, string> = {
  win: 'Win',
  loss: 'Loss',
  draw: 'Draw',
}

// Result codes that appear on BOTH sides when the game was a draw. Any
// other non-"win" code is a loss (the other side's result is "win").
const DRAW_REASONS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
])

const REASON_LABELS: Record<string, string> = {
  checkmated: 'checkmate',
  resigned: 'resignation',
  timeout: 'timeout',
  abandoned: 'abandonment',
  agreed: 'agreement',
  repetition: 'repetition',
  stalemate: 'stalemate',
  insufficient: 'insufficient material',
  '50move': 'the 50-move rule',
  timevsinsufficient: 'timeout vs. insufficient material',
  kingofthehill: 'king of the hill',
  threecheck: 'three-check',
  bughousepartnerlose: "bughouse partner's loss",
}

/** The named player's outcome in `game`, or null if they aren't in either seat. */
export function outcomeForPlayer(game: ChesscomGame, username: string): GameOutcome | null {
  const lower = username.toLowerCase()
  const isWhite = game.white.username.toLowerCase() === lower
  const isBlack = game.black.username.toLowerCase() === lower
  if (!isWhite && !isBlack) return null

  const own = isWhite ? game.white.result : game.black.result
  if (own === 'win') return 'win'
  if (DRAW_REASONS.has(own)) return 'draw'
  return 'loss'
}

/** Which color the named player had in `game`. Defaults to "white" if they aren't in either seat. */
export function playerColor(game: ChesscomGame, username: string): 'white' | 'black' {
  return game.black.username.toLowerCase() === username.toLowerCase() ? 'black' : 'white'
}

/** The other player's username, relative to the named player's seat in `game`. */
export function opponentUsername(game: ChesscomGame, username: string): string {
  return playerColor(game, username) === 'white' ? game.black.username : game.white.username
}

function label(reason: string): string {
  return REASON_LABELS[reason] ?? reason
}

/** A human-readable description of how the game ended, e.g. "White won by checkmate". */
export function describeTermination(game: ChesscomGame): string {
  const { white, black } = game
  if (DRAW_REASONS.has(white.result) && DRAW_REASONS.has(black.result)) {
    return `Draw by ${label(white.result)}`
  }
  if (white.result === 'win') return `White won by ${label(black.result)}`
  if (black.result === 'win') return `Black won by ${label(white.result)}`
  return 'Game result unknown'
}

/** Natural-language date for the game list (e.g. "Aug 21, 2026"), from Chess.com's end_time (epoch seconds). */
export function formatGameDate(endTimeSeconds: number): string {
  return new Date(endTimeSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
