import type { EvalResult, CoachedMove, GameSummary, MoveTag } from '../types'

const BOOK_PLY_COUNT = 8

const GENERIC_TEMPLATES: Record<Exclude<MoveTag, 'book'>, string[]> = {
  best: [
    "That was the engine's top choice — great move!",
    'Best move on the board — nice find.',
    "Right out of the engine's playbook — well played.",
  ],
  good: [
    'A solid, reasonable move.',
    'Sound move — no complaints here.',
    'A reasonable choice for this position.',
  ],
  inaccuracy: [
    'That move gives up a small edge — there was a better option.',
    "Slightly loose — the engine saw something a bit stronger.",
  ],
  mistake: [
    'That move loses a meaningful advantage. Worth a second look.',
    'A costlier slip than it looks — the position swung noticeably.',
  ],
  blunder: [
    'That move loses material or the game outright — a costly slip.',
    'A serious error — that handed over a big chunk of the advantage.',
  ],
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

/**
 * Cycles through a tag's phrasing pool by ply so the same tag doesn't always
 * produce the exact same sentence (e.g. every "best" move repeating
 * verbatim). Deterministic — no randomness, so tests stay reproducible.
 */
function pickPhrasing(tag: Exclude<MoveTag, 'book'>, ply: number): string {
  const pool = GENERIC_TEMPLATES[tag]
  return pool[ply % pool.length]
}

function explanationFor(tag: MoveTag, san: string, ply: number, lossCp: number, mateIn?: number): string {
  if (tag === 'book') return ''
  const phrasing = pickPhrasing(tag, ply)
  if (tag === 'best' || tag === 'good') return phrasing
  // A missed-mate blunder's raw centipawn swing can be tiny or even negative
  // (mate scores don't behave like ordinary eval deltas) — describe the
  // forced mate itself rather than a misleading pawn count.
  if (mateIn !== undefined) {
    return `${san}: ${phrasing} (hands over a forced mate in ${mateIn})`
  }
  // Otherwise reference the actual size of the swing so worse mistakes read
  // as worse, rather than every inaccuracy/mistake/blunder sounding
  // interchangeable.
  const pawnsLost = (lossCp / 100).toFixed(1)
  return `${san}: ${phrasing} (about ${pawnsLost} pawns lost)`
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
 * Pure function: tags and explains a single move given the engine eval of
 * the position right before it (`prevEval`, absent only for the very first
 * move) and right after it (`currentEval`). Shared by `coachGame`'s batch
 * pass over a whole mainline and by on-the-fly coaching of a single
 * variation move as it's played (see `attachEval`'s caller in App.tsx).
 * First BOOK_PLY_COUNT plies are always tagged 'book' with no commentary.
 */
export function coachMove(
  ply: number,
  san: string,
  prevEval: EvalResult | undefined,
  currentEval: EvalResult
): CoachedMove {
  if (ply < BOOK_PLY_COUNT) {
    return { ply, tag: 'book', explanation: '' }
  }

  const whiteToMove = ply % 2 === 0
  const prevEvalCp = prevEval?.evalCp ?? 0
  const loss = centipawnLoss(prevEvalCp, currentEval.evalCp, whiteToMove)
  // `mate` is White-perspective (see EvalResult). After White's move, a
  // negative mate means Black now has a forced mate; after Black's move, a
  // positive mate means White now has one. Either way the mover handed the
  // opponent a forced mate -> blunder.
  const missedMate =
    currentEval.mate !== undefined &&
    ((whiteToMove && currentEval.mate < 0) || (!whiteToMove && currentEval.mate > 0))
  // currentEval describes the position AFTER this move, so its bestMove is
  // advice for the opponent. The move the engine wanted played AT this ply
  // is the bestMove of the position BEFORE it: prevEval.
  const isBestMove = san === prevEval?.bestMove
  const tag: MoveTag = missedMate ? 'blunder' : tagForLoss(loss, isBestMove)

  const mateIn = missedMate ? Math.abs(currentEval.mate!) : undefined
  return { ply, tag, explanation: explanationFor(tag, san, ply, loss, mateIn) }
}

/**
 * Pure function: given a game's moves and per-ply engine evals, returns a
 * tag + plain-language explanation per move plus a per-game summary.
 */
export function coachGame(
  moves: string[],
  evals: EvalResult[]
): { coachedMoves: CoachedMove[]; summary: GameSummary } {
  const coachedMoves: CoachedMove[] = moves.map((san, ply) =>
    coachMove(ply, san, evals[ply - 1], evals[ply])
  )

  return { coachedMoves, summary: buildSummary(coachedMoves) }
}
