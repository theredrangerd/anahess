// src/components/EvalBar.tsx
import type { EvalResult } from '../types'
import { evalBarFillPercent, evalBarLabel } from '../lib/evalBar'

interface EvalBarProps {
  evalResult: EvalResult | undefined
  /** The position's FEN, used to detect an already-checkmated position (see evalBar.ts). */
  fen: string
}

/**
 * Chess.com-style vertical eval bar: filled from the bottom with White's
 * share of the position, proportional to a sigmoid-scaled centipawn score.
 * Always oriented White-at-bottom regardless of board orientation, since
 * the underlying evalCp/mate are themselves always White-relative.
 */
export function EvalBar({ evalResult, fen }: EvalBarProps) {
  const fillPercent = evalBarFillPercent(evalResult, fen)
  const label = evalBarLabel(evalResult, fen)

  return (
    <div className="eval-bar" aria-label={`Evaluation: ${label || 'not yet analyzed'}`}>
      <div className="eval-bar-fill" style={{ height: `${fillPercent}%` }}>
        {/* Sits right at the White/Black fill boundary, whichever side leads. */}
        {label && <span className="eval-bar-label">{label}</span>}
      </div>
    </div>
  )
}
