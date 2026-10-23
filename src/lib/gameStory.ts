// src/lib/gameStory.ts
// A few plain sentences on how a game went — tight, one-sided or a see-saw —
// read off the engine's eval after every move (the same line the eval bar
// draws). Written for the searched player ("you") when their color is known.

import type { CoachedMove, EvalResult, GameTree, MoveTag } from '../types'
import { getMainlinePath } from './gameTree'
import { whiteWinPercent } from './winPercent'

type Side = 'white' | 'black'

// Win% for White at which a side counts as "ahead" (about +1.1 pawns) and as
// clearly better (about +3). The same bands read from Black's side as 100 − x.
const AHEAD = 60
const CLEAR = 75
// How far past even the eval had to get for the game to count as lopsided,
// and for a single move to count as a turning point, in win% points.
const LOPSIDED_PEAK = CLEAR - 50
const TURNING_POINT_SWING = 20
// Below this many analyzed moves there's no story to tell.
const MIN_PLIES = 6

export interface StoryInput {
  moves: string[]
  /** Eval after each ply (index = ply). */
  evals: EvalResult[]
  /** Eval of the starting position, if known — what the first move is judged against. */
  rootEval?: EvalResult
  coachedMoves: CoachedMove[]
  /** The searched player's color. Without it the story names White and Black. */
  playerColor?: Side
}

const moveNumber = (ply: number) => Math.floor(ply / 2) + 1
const moveLabel = (ply: number, san: string) => `${moveNumber(ply)}${ply % 2 === 0 ? '.' : '…'} ${san}`
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function countsPhrase(coached: CoachedMove[], tags: MoveTag[]): string[] {
  const count = (tag: MoveTag) => coached.filter((m) => m.tag === tag).length
  const parts: string[] = []
  if (tags.includes('blunder') && count('blunder')) parts.push(plural(count('blunder'), 'blunder', 'blunders'))
  if (tags.includes('mistake') && count('mistake')) parts.push(plural(count('mistake'), 'mistake', 'mistakes'))
  if (tags.includes('inaccuracy') && count('inaccuracy')) {
    parts.push(plural(count('inaccuracy'), 'inaccuracy', 'inaccuracies'))
  }
  return parts
}

/** Null when there isn't enough analyzed game to say anything about its shape. */
export function describeGame({ moves, evals, rootEval, coachedMoves, playerColor }: StoryInput): string | null {
  const n = Math.min(moves.length, evals.length)
  if (n < MIN_PLIES) return null

  const pct = evals.slice(0, n).map(whiteWinPercent)
  const start = rootEval ? whiteWinPercent(rootEval) : 50

  const who = (side: Side) => (playerColor ? (side === playerColor ? 'you' : 'your opponent') : capitalize(side))
  const was = (side: Side) => (playerColor && side === playerColor ? 'were' : 'was')
  const sideOf = (p: number): Side | null => (p >= AHEAD ? 'white' : p <= 100 - AHEAD ? 'black' : null)

  // Who held the edge, and every time that changed hands (passing through
  // "even" doesn't count — the other side has to actually take over).
  let held: Side | null = null
  let firstEdge: { side: Side; ply: number } | null = null
  const flips: { to: Side; ply: number }[] = []
  for (let ply = 0; ply < pct.length; ply++) {
    const side = sideOf(pct[ply])
    if (!side || side === held) continue
    if (held) flips.push({ to: side, ply })
    else firstEdge = { side, ply }
    held = side
  }

  const whitePeak = Math.max(...pct) - 50
  const blackPeak = 50 - Math.min(...pct)
  const sentences: string[] = []

  if (flips.length >= 2) {
    sentences.push(
      `A back-and-forth game — the lead changed hands ${flips.length === 2 ? 'twice' : `${flips.length} times`}, so either side could have won.`
    )
  } else if (flips.length === 1 && firstEdge) {
    const first: { side: Side; ply: number } = firstEdge
    sentences.push(
      `${capitalize(who(first.side))} ${was(first.side)} better until about move ${moveNumber(flips[0].ply)}, then ${who(flips[0].to)} took over.`
    )
  } else if (firstEdge) {
    const edge: { side: Side; ply: number } = firstEdge
    const sidePeak = edge.side === 'white' ? whitePeak : blackPeak
    if (sidePeak >= LOPSIDED_PEAK) {
      // Did they keep it, or did it drift back toward even without the other side overtaking?
      const kept = pct.slice(edge.ply).every((p) => (edge.side === 'white' ? p : 100 - p) >= 40)
      sentences.push(
        `${capitalize(who(edge.side))} ${was(edge.side)} ${kept ? '' : 'mostly '}ahead from about move ${moveNumber(edge.ply)}${kept ? ' and never gave it back' : ''}.`
      )
    } else {
      sentences.push(
        `A fairly close game — ${who(edge.side)} held a small edge for a stretch but never a decisive one.`
      )
    }
  } else {
    sentences.push('A tight game — the evaluation stayed within about a pawn the whole way, so neither side got a real edge.')
  }

  // The single move that moved the needle most.
  let swingPly = -1
  let swingSize = 0
  for (let ply = 0; ply < pct.length; ply++) {
    const size = Math.abs(pct[ply] - (ply === 0 ? start : pct[ply - 1]))
    if (size > swingSize) {
      swingSize = size
      swingPly = ply
    }
  }
  if (swingPly >= 0 && swingSize >= TURNING_POINT_SWING) {
    const ply = swingPly
    const mover: Side = ply % 2 === 0 ? 'white' : 'black'
    const owner = playerColor
      ? mover === playerColor
        ? 'your'
        : "your opponent's"
      : `${capitalize(mover)}'s`
    const here = evals[ply]
    const before = ply === 0 ? rootEval : evals[ply - 1]
    const effect =
      here.mate !== undefined && here.mate !== 0
        ? 'which led to a forced mate'
        : `which swung the evaluation by about ${(Math.abs(here.evalCp - (before?.evalCp ?? 0)) / 100).toFixed(1)} pawns`
    sentences.push(`The turning point was ${owner} ${moveLabel(ply, moves[ply])}, ${effect}.`)
  }

  // How it looked from the player's chair: a win they let go, or a game they saved.
  if (playerColor) {
    const mine = pct.map((p) => (playerColor === 'white' ? p : 100 - p))
    const final = mine[mine.length - 1]
    if (Math.max(...mine) >= CLEAR && final <= 50) {
      sentences.push('You were clearly better at one point, but let it slip.')
    } else if (Math.min(...mine) <= 100 - CLEAR && final >= 50) {
      sentences.push('You were in real trouble at one point but fought your way back.')
    }
  }

  // Their own slips (or both sides', when the player isn't known).
  const mineCoached = playerColor
    ? coachedMoves.filter((_, ply) => (ply % 2 === 0) === (playerColor === 'white'))
    : coachedMoves
  const slips = countsPhrase(mineCoached, ['blunder', 'mistake', 'inaccuracy'])
  if (slips.length) {
    sentences.push(playerColor ? `You made ${joinList(slips)}.` : `The game had ${joinList(slips)}.`)
  } else {
    sentences.push(
      playerColor
        ? "You didn't make a single blunder, mistake or inaccuracy."
        : 'No blunders, mistakes or inaccuracies were flagged.'
    )
  }

  return sentences.join(' ')
}

/**
 * The story for a game loaded from the saved cache, rebuilt from the evals
 * and coaching already stored on its mainline — so games analyzed before
 * this existed get it too. Null if the mainline isn't fully analyzed.
 */
export function describeSavedGame(tree: GameTree, playerColor: Side): string | null {
  const mainline = getMainlinePath(tree)
  if (mainline.some((node) => !node.eval || !node.coached)) return null
  return describeGame({
    moves: mainline.map((node) => node.san ?? ''),
    evals: mainline.map((node) => node.eval!),
    rootEval: tree.nodes[tree.rootId].eval,
    coachedMoves: mainline.map((node, ply) => ({ ply, ...node.coached! })),
    playerColor,
  })
}
