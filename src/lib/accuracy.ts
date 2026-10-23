import { centipawnLoss } from './centipawnLoss'
import type { EvalResult } from '../types'

export interface AccuracyResult {
  white: number
  black: number
}

// Public, widely-used approximation of Chess.com's own (proprietary,
// undisclosed) accuracy algorithm — this is Lichess's published formula
// (https://lichess.org/page/accuracy), which Lichess itself calibrated to
// approximate Chess.com's numbers. NOT an exact match to Chess.com's real
// figure — good enough as a rough per-player quality signal in the game list.
//
// It's a two-step conversion, not a direct function of centipawn loss:
// centipawn eval -> White's win probability (sigmoid), THEN the *drop* in
// win probability the mover's move caused -> accuracy (exponential decay).
// Skipping the win% step and feeding raw centipawn loss into the decay
// directly (as an earlier version of this file did) saturates to 0 far too
// easily, since cp swings routinely run into the hundreds/thousands while
// this decay expects a bounded 0-100 win-percentage-point drop.

// Centipawn eval (White-perspective) -> White's win percentage (0-100).
// Same sigmoid Lichess uses to calibrate against real game outcomes.
function centipawnToWinPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

// Win-percentage-point drop -> accuracy for that move.
function accuracyFromWinPercentLoss(winPercentLoss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * winPercentLoss) - 3.1669
  return Math.max(0, Math.min(100, raw))
}

function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

// A forced-mate score has no `cp` line from Stockfish (see stockfishEngine.ts),
// so `evalCp` stays stale/zero while the real magnitude lives in `mate`.
// Saturate it to a conventional +/-1000cp, sign matching `mate`'s sign
// (both are White-perspective, per EvalResult's documented contract) —
// same idea coachingEngine.ts's `missedMate` logic applies, just expressed
// as a centipawn value here instead of a special-cased tag.
const MATE_SATURATION_CP = 1000

function effectiveEvalCp(evalResult: EvalResult): number {
  if (evalResult.mate === undefined) return evalResult.evalCp
  // mate 0 (checkmate on the board) has no sign — evalCp says who won (see CHECKMATE_CP).
  const whiteWins = evalResult.mate === 0 ? evalResult.evalCp > 0 : evalResult.mate > 0
  return whiteWins ? MATE_SATURATION_CP : -MATE_SATURATION_CP
}

/**
 * Each side's approximate accuracy across ALL of their moves in `moves`
 * (including the opening-book plies coachingEngine.ts tags 'book' for
 * coaching purposes only — accuracy has no such exemption, matching
 * Chess.com's own behavior). `evals[i]` is the position after `moves[i]`,
 * same indexing convention as coachGame.
 */
export function computeAccuracy(moves: string[], evals: EvalResult[]): AccuracyResult {
  const whiteLosses: number[] = []
  const blackLosses: number[] = []

  moves.forEach((_, ply) => {
    const prevEvalCp = evals[ply - 1] ? effectiveEvalCp(evals[ply - 1]) : 0
    const currentEvalCp = effectiveEvalCp(evals[ply])
    // centipawnLoss just computes a signed swing between two White-relative
    // values from the mover's perspective — reusing it here on win%
    // (rather than raw cp) values is the same math, just applied post-sigmoid.
    const prevWinPercent = centipawnToWinPercent(prevEvalCp)
    const currentWinPercent = centipawnToWinPercent(currentEvalCp)
    const whiteToMove = ply % 2 === 0
    const loss = Math.max(0, centipawnLoss(prevWinPercent, currentWinPercent, whiteToMove))
    ;(whiteToMove ? whiteLosses : blackLosses).push(loss)
  })

  return {
    white: Math.round(accuracyFromWinPercentLoss(average(whiteLosses)) * 10) / 10,
    black: Math.round(accuracyFromWinPercentLoss(average(blackLosses)) * 10) / 10,
  }
}
