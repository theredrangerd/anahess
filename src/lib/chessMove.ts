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

export interface SanMoveAttempt extends MoveAttempt {
  from: string
  to: string
}

/**
 * Plays an already-known SAN move (e.g. the engine's `bestMove`, for the
 * best-move/hint buttons) against a FEN, returning the resulting FEN plus
 * the from/to squares so the board can highlight the piece that moved.
 */
export function tryMoveSan(fen: string, san: string): SanMoveAttempt | null {
  const chess = new Chess(fen)
  try {
    const move = chess.move(san)
    return { san: move.san, fen: chess.fen(), from: move.from, to: move.to }
  } catch {
    return null
  }
}
