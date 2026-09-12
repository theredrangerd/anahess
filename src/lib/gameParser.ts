// src/lib/gameParser.ts
import { Chess } from 'chess.js'
import type { ParsedGame } from '../types'

/**
 * Parses a raw PGN into a move list, per-ply FEN snapshots, and metadata.
 * Returns null (rather than throwing) for malformed/unparseable PGNs so
 * callers can skip the game instead of crashing the game list.
 */
export function parseGame(pgn: string): ParsedGame | null {
  const chess = new Chess()

  try {
    chess.loadPgn(pgn)
  } catch {
    return null
  }

  const history = chess.history()
  if (history.length === 0) {
    return null // e.g. aborted game with no moves
  }

  const headers = chess.getHeaders()
  const replay = new Chess()
  const fenAtPly: string[] = []

  for (const san of history) {
    replay.move(san)
    fenAtPly.push(replay.fen())
  }

  return {
    moves: history,
    fenAtPly,
    metadata: {
      white: headers.White ?? 'unknown',
      black: headers.Black ?? 'unknown',
      result: headers.Result ?? '*',
      date: headers.Date ?? 'unknown',
    },
  }
}
