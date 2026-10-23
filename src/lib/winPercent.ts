// src/lib/winPercent.ts
// Eval -> winning-chances conversion shared by move tagging and the game story.

import type { EvalResult } from '../types'

// Centipawns don't map linearly onto practical winning chances: the gap
// between +50 and -100 is the difference between "slightly better" and
// "slightly worse", while the same 150cp gap between +900 and +750 is
// meaningless — both are just "totally winning". A flat cp threshold treats
// those two cases identically, which is wrong in both directions (too
// lenient deep in a winning position, too strict near equality). Converting
// through win probability first (same logistic curve Lichess uses for its
// accuracy/win% stat) fixes that. Coefficient/formula: standard
// centipawn-to-win% conversion, from White's perspective.
export function cpToWinPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

/**
 * White's win probability (0-100) for an eval. A forced mate counts as a
 * certain result: a mate position's evalCp isn't meaningful, so without
 * this, throwing away a forced mate could read as no loss at all. (mate 0 —
 * already checkmated — has no sign, so it falls back to evalCp.)
 */
export function whiteWinPercent(e: EvalResult): number {
  if (e.mate !== undefined && e.mate !== 0) return e.mate > 0 ? 100 : 0
  return cpToWinPercent(e.evalCp)
}

