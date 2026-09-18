import { centipawnLoss } from './centipawnLoss'
import type { EvalResult } from '../types'

export interface AccuracyResult {
  white: number
  black: number
}

// Public, widely-used approximation of Chess.com's own (proprietary,
// undisclosed) accuracy algorithm, based on average centipawn loss (ACPL).
// NOT an exact match to Chess.com's real number — good enough as a rough
// per-player quality signal in the game list.
function accuracyFromAcpl(acpl: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * acpl) - 3.1669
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
  return evalResult.mate > 0 ? MATE_SATURATION_CP : -MATE_SATURATION_CP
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
    const whiteToMove = ply % 2 === 0
    const loss = Math.max(0, centipawnLoss(prevEvalCp, currentEvalCp, whiteToMove))
    ;(whiteToMove ? whiteLosses : blackLosses).push(loss)
  })

  return {
    white: Math.round(accuracyFromAcpl(average(whiteLosses)) * 10) / 10,
    black: Math.round(accuracyFromAcpl(average(blackLosses)) * 10) / 10,
  }
}
