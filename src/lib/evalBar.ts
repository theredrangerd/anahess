// src/lib/evalBar.ts
// Pure formatting/scaling helpers for the vertical eval bar, kept separate
// from EvalBar.tsx so the math is unit-testable without rendering.
import { Chess } from 'chess.js'
import type { EvalResult } from '../types'

// Sigmoid-ish scaling (tanh) so a small edge moves the bar noticeably while
// a huge material lead doesn't blow past the bar's ends — mirrors how
// Chess.com's eval bar compresses large advantages. evalCp is always
// White-relative (see EvalResult), so the result is too: 50 is dead equal,
// >50 favors White, <50 favors Black.
const SCALE_CP = 400

/**
 * Ground-truth winner for an already-checkmated position, or null otherwise.
 *
 * Deliberately bypasses `evalResult.mate` for this case: Stockfish reports
 * "score mate 0" for a position where the side to move is already
 * checkmated, and `normalizeToWhitePerspective` negates that for
 * Black-to-move positions — but 0 and -0 compare equal to "not > 0", so the
 * naive `mate > 0` sign check always read a finished game as a Black win,
 * regardless of who actually delivered the mate. Reading the board directly
 * sidesteps that sign ambiguity entirely.
 */
function checkmateWinner(fen: string | undefined): 'white' | 'black' | null {
  if (!fen) return null
  const chess = new Chess(fen)
  if (!chess.isCheckmate()) return null
  // The side to move is the one with no legal moves left, i.e. the loser.
  return chess.turn() === 'w' ? 'black' : 'white'
}

/**
 * The checkmated king's square (e.g. "e8") if `fen` is a checkmate position,
 * or null otherwise — for highlighting the mated king on the board, so a
 * checkmate ending is visually unambiguous rather than relying on the
 * termination text alone.
 */
export function checkmatedKingSquare(fen: string | undefined): string | null {
  if (!fen) return null
  const chess = new Chess(fen)
  if (!chess.isCheckmate()) return null
  const loser = chess.turn() // side to move has no legal moves left, i.e. the loser
  for (const row of chess.board()) {
    for (const square of row) {
      if (square && square.type === 'k' && square.color === loser) return square.square
    }
  }
  return null
}

/**
 * Percentage (0-100) of the bar that should be filled as White's. `fen` is
 * optional context used only to special-case an already-checkmated
 * position (see `checkmateWinner`); the eval-based scaling below already
 * handles a "forced mate in N" position where the game hasn't ended yet.
 */
export function evalBarFillPercent(evalResult: EvalResult | undefined, fen?: string): number {
  const winner = checkmateWinner(fen)
  if (winner) return winner === 'white' ? 100 : 0
  if (!evalResult) return 50
  if (evalResult.mate !== undefined) return evalResult.mate > 0 ? 100 : 0
  return 50 + 50 * Math.tanh(evalResult.evalCp / SCALE_CP)
}

/** Label shown on the bar: "+1.4"/"-0.3", "M3" for a forced mate, "1-0"/"0-1" once checkmate has happened, or blank with no eval yet. */
export function evalBarLabel(evalResult: EvalResult | undefined, fen?: string): string {
  const winner = checkmateWinner(fen)
  if (winner) return winner === 'white' ? '1-0' : '0-1'
  if (!evalResult) return ''
  if (evalResult.mate !== undefined) return `M${Math.abs(evalResult.mate)}`
  const pawns = evalResult.evalCp / 100
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`
}
