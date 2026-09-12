import type { EvalResult, CoachedMove, GameSummary, MoveTag } from '../types'

const BOOK_PLY_COUNT = 8

const GENERIC_TEMPLATES: Record<Exclude<MoveTag, 'book'>, string[]> = {
  best: ['That was the engine\'s top choice — great move!'],
  good: ['A solid, reasonable move.'],
  inaccuracy: ['That move gives up a small edge — there was a better option.'],
  mistake: ['That move loses a meaningful advantage. Worth a second look.'],
  blunder: ['That move loses material or the game outright — a costly slip.'],
}

/** Signed centipawn loss for the side to move, relative to the position before their move. */
function centipawnLoss(prevEvalCp: number, currentEvalCp: number, whiteToMove: boolean): number {
  const swing = currentEvalCp - prevEvalCp
  // evalCp is always from White's perspective. A White move loses value when the
  // eval drops (swing negative) -> loss = -swing. A Black move loses value when the
  // eval rises (swing positive, i.e. gets better for White / worse for Black) -> loss = swing.
  return whiteToMove ? -swing : swing
}

function tagForLoss(loss: number, isBestMove: boolean): MoveTag {
  if (isBestMove) return 'best'
  if (loss >= 300) return 'blunder'
  if (loss >= 100) return 'mistake'
  if (loss >= 50) return 'inaccuracy'
  return 'good'
}

function explanationFor(tag: MoveTag, san: string): string {
  if (tag === 'book' || tag === 'best' || tag === 'good') {
    return tag === 'book' ? '' : GENERIC_TEMPLATES[tag][0]
  }
  const pool = GENERIC_TEMPLATES[tag]
  return `${san}: ${pool[0]}`
}

function buildSummary(coachedMoves: CoachedMove[]): GameSummary {
  const blunders = coachedMoves.filter((m) => m.tag === 'blunder').length
  const mistakes = coachedMoves.filter((m) => m.tag === 'mistake').length
  const inaccuracies = coachedMoves.filter((m) => m.tag === 'inaccuracy').length

  const parts: string[] = []
  if (blunders > 0) parts.push(`${blunders} blunder${blunders === 1 ? '' : 's'}`)
  if (mistakes > 0) parts.push(`${mistakes} mistake${mistakes === 1 ? '' : 's'}`)
  if (inaccuracies > 0) parts.push(`${inaccuracies} inaccurac${inaccuracies === 1 ? 'y' : 'ies'}`)

  const summaryText =
    parts.length === 0
      ? 'Clean game — no notable blunders, mistakes, or inaccuracies flagged!'
      : `${parts.join(', ')} this game — let's look at those.`

  return { blunders, mistakes, inaccuracies, summaryText }
}

/**
 * Pure function: given a game's moves and per-ply engine evals, returns a
 * tag + plain-language explanation per move plus a per-game summary.
 * First BOOK_PLY_COUNT plies are always tagged 'book' with no commentary.
 */
export function coachGame(
  moves: string[],
  evals: EvalResult[]
): { coachedMoves: CoachedMove[]; summary: GameSummary } {
  const coachedMoves: CoachedMove[] = moves.map((san, ply) => {
    if (ply < BOOK_PLY_COUNT) {
      return { ply, tag: 'book', explanation: '' }
    }

    const whiteToMove = ply % 2 === 0
    const prevEvalCp = evals[ply - 1]?.evalCp ?? 0
    const currentEval = evals[ply]
    const loss = centipawnLoss(prevEvalCp, currentEval.evalCp, whiteToMove)
    // `mate` is White-perspective (see EvalResult). After White's move, a
    // negative mate means Black now has a forced mate; after Black's move, a
    // positive mate means White now has one. Either way the mover handed the
    // opponent a forced mate -> blunder.
    const missedMate =
      currentEval.mate !== undefined &&
      ((whiteToMove && currentEval.mate < 0) || (!whiteToMove && currentEval.mate > 0))
    // evals[ply] describes the position AFTER this move, so its bestMove is
    // advice for the opponent. The move the engine wanted played AT this ply
    // is the bestMove of the position BEFORE it: evals[ply - 1]. (ply >=
    // BOOK_PLY_COUNT here, so ply - 1 always exists.)
    const isBestMove = san === evals[ply - 1]?.bestMove
    const tag: MoveTag = missedMate ? 'blunder' : tagForLoss(loss, isBestMove)

    return { ply, tag, explanation: explanationFor(tag, san) }
  })

  return { coachedMoves, summary: buildSummary(coachedMoves) }
}
