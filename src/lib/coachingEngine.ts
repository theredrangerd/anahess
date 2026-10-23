import type { EvalResult, CoachedMove, GameSummary, MoveTag, MoveCoaching } from '../types'
import { centipawnLoss } from './centipawnLoss'
import { computeAccuracy } from './accuracy'
import { Chess } from 'chess.js'
import { isMaterialSacrifice, maxMaterialLossAlongLine } from './material'
import { isKnownOpeningLine } from './openings'
import { cpToWinPercent, whiteWinPercent } from './winPercent'
import { describeGame } from './gameStory'
import { moveFacts } from './moveFacts'

const BOOK_PLY_COUNT = 8
// Within BOOK_PLY_COUNT, a move costing this many win% points or more (the
// inaccuracy cutoff, see tagForLoss) is judged rather than called book.
const BOOK_MAX_WIN_LOSS = 5

const GENERIC_TEMPLATES: Record<Exclude<MoveTag, 'book'>, string[]> = {
  brilliant: [
    "Brilliant! That's a real sacrifice, and it holds up — great vision.",
    'Brilliant move — giving up material there takes some nerve, and it works.',
  ],
  best: [
    "That was the engine's top choice — great move!",
    'Best move on the board — nice find.',
    "Right out of the engine's playbook — well played.",
  ],
  excellent: [
    "Excellent — right up there with the engine's top pick.",
    'Excellent move — barely any difference from the best option here.',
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

// 'blunder' is reserved for an ACTIVE mistake — the mover left a piece just
// hanging (material actually dropped, per hangsMaterial/isMaterialSacrifice),
// not merely "the eval swung by a lot". A big centipawn swing on its own is
// extremely common even in solid play (missing a quiet positional idea,
// letting a plan slip) and doesn't mean anything was concretely given away;
// bucketing that as 'blunder' overloads the word and makes it fire on nearly
// every game. Without a hung piece, even a huge swing tops out at 'mistake'.
//
// The hung piece alone isn't enough either: hangsMaterial only sees that
// material vanished across the move pair, not whether THIS move caused it.
// When the loss was already forced (a rook attacked by a checking bishop that
// falls whichever way the king steps), every legal move "hangs" it — but the
// eval before the move already priced that in, so `loss` (measured against
// the best available move) stays small. Requiring a real eval loss as well
// means a move is only a blunder if a clearly better option existed.
//
// `winLoss` is in win-percentage points (see cpToWinPercent), not
// centipawns: near equality these cutoffs land close to the old flat
// 20/50/100cp ones, but they get more forgiving as the position becomes
// lopsided, where the same centipawns matter far less.
//
// Besides a hung piece, two other concrete, single-move errors count as
// blunders: allowing a forced mate that wasn't already coming (a back-rank
// mate loses no material before it lands), and stalemating the opponent.
// All three still need a real win% loss, so a forced loss in an already-
// decided position isn't pinned on whichever move happened to be played.
function tagForLoss(
  winLoss: number,
  isBestMove: boolean,
  isBrilliant: boolean,
  concreteError: boolean
): MoveTag {
  if (isBestMove) return isBrilliant ? 'brilliant' : 'best'
  if (concreteError && winLoss >= BLUNDER_MIN_WIN_LOSS) return 'blunder'
  if (winLoss >= 10) return 'mistake'
  if (winLoss >= 5) return 'inaccuracy'
  if (winLoss >= 2) return 'good'
  return isBrilliant ? 'brilliant' : 'excellent'
}

// Net material (pawn units) that counts as "hung" for a blunder, read off
// the engine's predicted line 2 and 4 plies after the move: 2 rather than a
// minor piece's 3 so a bishop-for-pawn giveaway counts. 4 plies reaches a
// piece that only falls after an intervening check (...Bxf2+ Kh1 Bxe1).
const HUNG_MATERIAL = 2
const HUNG_LINE_PLIES = [2, 4]

// A "sacrifice" isn't one if the best alternative gave up material too —
// the loss was forced (e.g. a fork: every king move drops the rook). Read
// off the alternative line 3 plies from the position before the move: the
// alternative itself, the reply, and the mover's recapture.
const FORCED_LOSS_MATERIAL = 2
const ALTERNATIVE_LINE_PLIES = [3]

// Minimum win% loss (vs the best move) for a hung piece to count as a
// blunder — about 170cp near equality. Below a minor piece's ~300cp on
// purpose: the engine often finds a little compensation for dropped
// material, and a hung piece that still costs this much is an active error.
const BLUNDER_MIN_WIN_LOSS = 15

/** Win probability (0-100) from the perspective of whoever is about to move. */
function moverWinPercent(evalCp: number, whiteToMove: boolean): number {
  const whiteWinPercent = cpToWinPercent(evalCp)
  return whiteToMove ? whiteWinPercent : 100 - whiteWinPercent
}

// Below this many percentage points of win probability, two lines count as
// "comparably good" — a real alternative existed. (Replaces a naive flat cp
// gap, which either over- or under-counted depending on how lopsided the
// position already was — see cpToWinPercent's comment.) Kept tight: a
// "brilliant" tag should mean the second-best line was a genuine, close
// alternative — not just "also decent" — otherwise it fires on any sacrifice
// that happened to be slightly ahead of a mediocre second choice.
const FORCED_ALTERNATIVE_WIN_PCT_GAP = 5

// A sacrifice in an already-decided position isn't a meaningful risk — giving
// up material when you're already winning 95%+ of the time (or lost that
// badly) isn't "hard to find" or brave, it's just cleanup or a desperate
// flail. Outside this window around 50/50, a sac never counts as brilliant,
// regardless of the win% gap to the second-best line (this is what actually
// excludes "sac'd a piece while already +9" from getting tagged brilliant —
// a flat cp gap alone couldn't distinguish that from a genuine toss-up).
// Kept narrow so "brilliant" stays reserved for genuinely balanced,
// hard-to-read positions rather than any sac made while comfortably ahead.
const BLOWOUT_WIN_PCT_MARGIN = 25

/**
 * Did the position right before this move offer a real alternative to the
 * sacrifice — i.e. was it NOT the only good move, AND was the position not
 * already decided one way or the other? A forced mating attack
 * (prevEval.mate set) always counts as "yes" regardless of the above:
 * finding the precise winning sequence in a forced mate is exactly the kind
 * of thing a brilliancy tag is for, even though the position is inherently
 * "decided" (that's the whole point of a mating attack) and there was
 * technically only one move that didn't blow the win. Otherwise this needs
 * prevEval.secondBestEvalCp (the engine's second line, via MultiPV — see
 * stockfishEngine.ts) to be close enough to the best line's eval, in win%
 * terms; if that data is missing (too few legal moves for a real second
 * line, or the engine simply didn't report one), that itself is a signal
 * there wasn't a real alternative, so this defaults to "no".
 */
function hadComparableAlternative(prevEval: EvalResult | undefined, whiteToMove: boolean): boolean {
  if (!prevEval) return false
  if (prevEval.mate !== undefined) return true
  if (Math.abs(moverWinPercent(prevEval.evalCp, whiteToMove) - 50) > BLOWOUT_WIN_PCT_MARGIN) return false
  if (prevEval.secondBestEvalCp === undefined) return false
  const bestPct = moverWinPercent(prevEval.evalCp, whiteToMove)
  const secondPct = moverWinPercent(prevEval.secondBestEvalCp, whiteToMove)
  return Math.abs(bestPct - secondPct) < FORCED_ALTERNATIVE_WIN_PCT_GAP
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

function explanationFor(
  tag: MoveTag,
  san: string,
  ply: number,
  lossCp: number,
  mateIn?: number,
  stalemate?: boolean
): string {
  if (tag === 'book') return ''
  const phrasing = pickPhrasing(tag, ply)
  if (tag === 'best' || tag === 'good' || tag === 'excellent' || tag === 'brilliant') return phrasing
  // A stalemate's eval is a flat 0.00, so a pawn count would read as "0.0
  // pawns lost" — name what actually happened instead.
  if (stalemate) return `${san}: ${phrasing} (stalemate — that throws away the win)`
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

function buildSummary(
  coachedMoves: CoachedMove[],
  moves: string[],
  evals: EvalResult[],
  rootEval?: EvalResult,
  playerColor?: 'white' | 'black'
): GameSummary {
  const blunders = coachedMoves.filter((m) => m.tag === 'blunder').length
  const mistakes = coachedMoves.filter((m) => m.tag === 'mistake').length
  const inaccuracies = coachedMoves.filter((m) => m.tag === 'inaccuracy').length

  const parts: string[] = []
  if (blunders > 0) parts.push(`${blunders} blunder${blunders === 1 ? '' : 's'}`)
  if (mistakes > 0) parts.push(`${mistakes} mistake${mistakes === 1 ? '' : 's'}`)
  if (inaccuracies > 0) parts.push(`${inaccuracies} inaccurac${inaccuracies === 1 ? 'y' : 'ies'}`)

  // How the game went, from the eval line; the plain counts are only the
  // fallback for a game too short (or too unanalyzed) to have a shape.
  const counts =
    parts.length === 0
      ? 'Clean game — no notable blunders, mistakes, or inaccuracies flagged!'
      : `${parts.join(', ')} this game — let's look at those.`
  const summaryText = describeGame({ moves, evals, rootEval, coachedMoves, playerColor }) ?? counts

  return { blunders, mistakes, inaccuracies, summaryText, accuracy: computeAccuracy(moves, evals) }
}

/**
 * Context around a move. All optional: without it a move still gets tagged
 * from the evals alone, just without the board-based checks (hung material,
 * sacrifices, stalemate) or named-opening book detection.
 */
export interface MoveContext {
  /** Right before the move. */
  before?: string
  /** Right after the move. */
  after?: string
  /** Two plies later — after the opponent's actual reply — if the game goes that far. */
  afterReply?: string
  /** The game so far (including this move) is still within a named opening line. */
  inKnownOpening?: boolean
}

function isStalemate(fen: string | undefined): boolean {
  if (!fen) return false
  try {
    return new Chess(fen).isStalemate()
  } catch {
    return false
  }
}

/**
 * Pure function: tags and explains a single move given the engine eval of
 * the position right before it (`prevEval`, absent only for the very first
 * move) and right after it (`currentEval`). Shared by `coachGame`'s batch
 * pass over a whole mainline and by on-the-fly coaching of a single
 * variation move as it's played (see `attachEval`'s caller in App.tsx).
 * Unremarkable moves in the first BOOK_PLY_COUNT plies are tagged 'book'
 * with no commentary (see the check in the body).
 */
export function coachMove(
  ply: number,
  san: string,
  prevEval: EvalResult | undefined,
  currentEval: EvalResult,
  /** Board positions and opening info around the move, when known — see MoveContext. */
  context: MoveContext = {}
): CoachedMove {
  const { before: fenBefore, after: fenAfter, afterReply: fenAfterReply } = context

  const whiteToMove = ply % 2 === 0
  const prevEvalCp = prevEval?.evalCp ?? 0
  const loss = centipawnLoss(prevEvalCp, currentEval.evalCp, whiteToMove)
  // How many win% points the move cost the mover — what the tag is based on
  // (see tagForLoss); `loss` in cp is still used for the explanation text.
  const prevWhiteWin = prevEval ? whiteWinPercent(prevEval) : 50
  const whiteWinSwing = whiteWinPercent(currentEval) - prevWhiteWin
  const winLoss = whiteToMove ? -whiteWinSwing : whiteWinSwing

  // Early moves are 'book' (no commentary) — but only while they're
  // unremarkable. A move that costs real ground, or that starts/ends a
  // forced mate, is judged like any other: otherwise the classic beginner
  // disasters (Scholar's mate's ...Nf6??) hide inside the opening. Moves of
  // a named opening stay book even if the engine dislikes them (gambits).
  if (ply < BOOK_PLY_COUNT) {
    const unremarkable = winLoss < BOOK_MAX_WIN_LOSS && currentEval.mate === undefined
    if (context.inKnownOpening || unremarkable) return { ply, tag: 'book', explanation: '' }
  }
  // `mate` is White-perspective (see EvalResult). After White's move, a
  // negative mate means Black now has a forced mate; after Black's move, a
  // positive mate means White now has one. Either way the mover handed the
  // opponent a forced mate. It also feeds isBrilliant (a sac that gets you
  // mated isn't brilliant) and the mate-in-N explanation text.
  const opponentMates = (e: EvalResult | undefined) =>
    e?.mate !== undefined && ((whiteToMove && e.mate < 0) || (!whiteToMove && e.mate > 0))
  const missedMate = opponentMates(currentEval)
  // Only "handed over" — a blunder, see tagForLoss — if the opponent didn't
  // already have a forced mate before this move: when every move gets
  // mated, none of them caused it.
  const handedOverMate = missedMate && !opponentMates(prevEval)
  // currentEval describes the position AFTER this move, so its bestMove is
  // advice for the opponent. The move the engine wanted played AT this ply
  // is the bestMove of the position BEFORE it: prevEval.
  const isBestMove = san === prevEval?.bestMove
  const moverColor = whiteToMove ? 'w' : 'b'
  // Did the mover's material actually drop by the opponent's reply? The
  // starting point for a 'brilliant' sacrifice.
  const sacrificedMaterial = isMaterialSacrifice(fenBefore, fenAfterReply, moverColor)
  // For a blunder, also follow the engine's predicted line a few plies on:
  // the actual reply alone misses material lost later, and a piece left
  // hanging that the opponent happened not to take is still hung.
  const lostAlongLine =
    currentEval.pv && fenBefore && fenAfter
      ? maxMaterialLossAlongLine(fenBefore, fenAfter, currentEval.pv, moverColor, HUNG_LINE_PLIES)
      : 0
  const hangsMaterial = sacrificedMaterial || lostAlongLine >= HUNG_MATERIAL
  // The alternative to compare against: the second-best line if this move
  // was the best one, otherwise the best line.
  const alternativeLine = isBestMove ? prevEval?.secondPv : prevEval?.pv
  const lossWasForced =
    alternativeLine && fenBefore
      ? maxMaterialLossAlongLine(fenBefore, fenBefore, alternativeLine, moverColor, ALTERNATIVE_LINE_PLIES) >=
        FORCED_LOSS_MATERIAL
      : false
  const isBrilliant =
    sacrificedMaterial && !lossWasForced && !missedMate && hadComparableAlternative(prevEval, whiteToMove)
  const stalemated = isStalemate(fenAfter)
  const tag: MoveTag = tagForLoss(winLoss, isBestMove, isBrilliant, hangsMaterial || handedOverMate || stalemated)

  const mateIn = missedMate ? Math.abs(currentEval.mate!) : undefined
  const explanation = explanationFor(tag, san, ply, loss, mateIn, stalemated)
  const isBadMove = tag === 'inaccuracy' || tag === 'mistake' || tag === 'blunder'

  const facts = moveFacts({
    san,
    color: moverColor,
    fenBefore,
    bestMove: prevEval?.bestMove,
    bestLine: prevEval?.pv,
    moverMateBefore:
      prevEval?.mate !== undefined ? (whiteToMove ? prevEval.mate : -prevEval.mate) : undefined,
    replyLine: currentEval.pv,
    isBadMove,
  })
  // tagForLoss never returns 'book' (that's decided up top), so the cast is safe.
  const phrasing = pickPhrasing(tag as Exclude<MoveTag, 'book'>, ply)
  const headline =
    isBadMove && mateIn !== undefined
      ? `This lets {opp} force checkmate in ${mateIn}${facts.backRankMate ? ' — a back-rank mate: {my} king has no escape squares' : ''}.`
      : isBadMove && stalemated
        ? 'This is stalemate — it throws away the win.'
        : (facts.headline ?? phrasing)

  const coached: CoachedMove = { ply, tag, explanation, headline }
  if (isBadMove) {
    if (prevEval?.bestMove && prevEval.bestMove !== san) coached.bestMove = prevEval.bestMove
    if (facts.bestReason) coached.bestReason = facts.bestReason
    if (facts.motif) coached.motif = facts.motif
    if (facts.threatSquare) coached.threatSquare = facts.threatSquare
    if (mateIn !== undefined) coached.mateIn = mateIn
    else if (!stalemated) coached.lossPawns = Math.max(0, Math.round(loss / 10) / 10)
  }
  return coached
}

/** The per-move fields the game tree stores (everything but the ply, which is its position). */
export function toMoveCoaching(coached: CoachedMove): MoveCoaching {
  return {
    tag: coached.tag,
    explanation: coached.explanation,
    headline: coached.headline,
    bestMove: coached.bestMove,
    bestReason: coached.bestReason,
    lossPawns: coached.lossPawns,
    mateIn: coached.mateIn,
    motif: coached.motif,
    threatSquare: coached.threatSquare,
  }
}

/**
 * Pure function: given a game's moves and per-ply engine evals, returns a
 * tag + plain-language explanation per move plus a per-game summary.
 * `fenAtPly` (post-move FEN per ply, as returned by parseGame) is optional
 * and only used to detect 'brilliant' sacrifices — omit it and every move
 * still tags fine, just never as 'brilliant'.
 */
export function coachGame(
  moves: string[],
  evals: EvalResult[],
  fenAtPly?: string[],
  /** Eval of the starting position, if known — what the first move is judged against. */
  rootEval?: EvalResult,
  /** The searched player's color — lets the game summary speak to them ("you"). */
  playerColor?: 'white' | 'black'
): { coachedMoves: CoachedMove[]; summary: GameSummary } {
  const coachedMoves: CoachedMove[] = moves.map((san, ply) =>
    coachMove(ply, san, ply === 0 ? rootEval : evals[ply - 1], evals[ply], {
      before: fenAtPly?.[ply - 1],
      after: fenAtPly?.[ply],
      afterReply: fenAtPly?.[ply + 1],
      inKnownOpening: isKnownOpeningLine(moves.slice(0, ply + 1)),
    })
  )

  return { coachedMoves, summary: buildSummary(coachedMoves, moves, evals, rootEval, playerColor) }
}
