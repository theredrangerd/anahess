// src/lib/chessMove.ts
import { Chess } from 'chess.js'

export interface MoveAttempt {
  san: string
  fen: string
}

/**
 * Attempts a from/to move (as produced by the interactive board's
 * drag-and-drop) against the given FEN. Returns the resulting SAN + FEN
 * on success, or null if the move is illegal. Always promotes to queen —
 * the board doesn't offer an underpromotion choice.
 */
export function tryMove(fen: string, from: string, to: string): MoveAttempt | null {
  const chess = new Chess(fen)
  try {
    const move = chess.move({ from, to, promotion: 'q' })
    return { san: move.san, fen: chess.fen() }
  } catch {
    return null
  }
}
