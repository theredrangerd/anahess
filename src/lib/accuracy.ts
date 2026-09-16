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
    const prevEvalCp = evals[ply - 1]?.evalCp ?? 0
    const currentEvalCp = evals[ply].evalCp
    const whiteToMove = ply % 2 === 0
    const loss = Math.max(0, centipawnLoss(prevEvalCp, currentEvalCp, whiteToMove))
    ;(whiteToMove ? whiteLosses : blackLosses).push(loss)
  })

  return {
    white: Math.round(accuracyFromAcpl(average(whiteLosses)) * 10) / 10,
    black: Math.round(accuracyFromAcpl(average(blackLosses)) * 10) / 10,
  }
}
