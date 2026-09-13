// src/lib/evalBar.ts
// Pure formatting/scaling helpers for the vertical eval bar, kept separate
// from EvalBar.tsx so the math is unit-testable without rendering.
import type { EvalResult } from '../types'

// Sigmoid-ish scaling (tanh) so a small edge moves the bar noticeably while
// a huge material lead doesn't blow past the bar's ends — mirrors how
// Chess.com's eval bar compresses large advantages. evalCp is always
// White-relative (see EvalResult), so the result is too: 50 is dead equal,
// >50 favors White, <50 favors Black.
const SCALE_CP = 400

/** Percentage (0-100) of the bar that should be filled as White's. */
export function evalBarFillPercent(evalResult: EvalResult | undefined): number {
  if (!evalResult) return 50
  if (evalResult.mate !== undefined) return evalResult.mate > 0 ? 100 : 0
  return 50 + 50 * Math.tanh(evalResult.evalCp / SCALE_CP)
}

/** Numeric label shown on the bar, e.g. "+1.4", "-0.3", or "M3". Blank if there's no eval yet. */
export function evalBarLabel(evalResult: EvalResult | undefined): string {
  if (!evalResult) return ''
  if (evalResult.mate !== undefined) return `M${Math.abs(evalResult.mate)}`
  const pawns = evalResult.evalCp / 100
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`
}
