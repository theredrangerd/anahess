// src/lib/moveFacts.ts
// Turns the engine's lines into concrete, plain-language reasons a move was
// good or bad ("Qxd5 takes your knight on f3", "Nxe5 wins a pawn"). Only
// states what the engine's own line shows happening on the board — material
// actually changing hands, or a mate — so it never names a pattern it
// hasn't confirmed. Named motifs (fork, pin, ...) would build on this.

import { Chess, type Square } from 'chess.js'
import { materialBalance } from './material'
import type { MotifId } from '../types'

type Color = 'w' | 'b'

const PIECE_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

interface Step {
  san: string
  color: Color
  /** Type letter of the piece that moved. */
  piece: string
  from: string
  to: string
  /** Type letter of the piece this move captured, if any. */
  captured?: string
  /** Position after this step. */
  fen: string
}

/** Plays `moves` (SAN or UCI, tried in that order) from `fen`, stopping at the first illegal one. */
function playLine(fen: string, moves: string[], maxPlies: number): Step[] {
  const steps: Step[] = []
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return steps
  }
  for (const m of moves.slice(0, maxPlies)) {
    try {
      const uci = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)
      const move = uci
        ? chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.length > 4 ? m[4] : undefined })
        : chess.move(m)
      steps.push({ san: move.san, color: move.color, piece: move.piece, from: move.from, to: move.to, captured: move.captured, fen: chess.fen() })
    } catch {
      break
    }
  }
  return steps
}

/**
 * The line as SAN from `fen`, cut off after the first checkmate (or where the
 * engine's line runs out / turns illegal). Used to show a forced mate's moves.
 */
export function lineToSan(fen: string, moves: string[], maxPlies = 16): string[] {
  const sans: string[] = []
  for (const step of playLine(fen, moves, maxPlies)) {
    sans.push(step.san)
    if (step.san.endsWith('#')) break
  }
  return sans
}

/** How much `color` is up in material at `fen` versus the `baselineFen` position. */
function gainSince(baselineFen: string, fen: string, color: Color): number {
  return materialBalance(fen, color) - materialBalance(baselineFen, color)
}

interface Win {
  /** Index into the line of the winning capture. */
  index: number
  step: Step
  /** Net material `color` is up once the opponent's answer is on the board. */
  net: number
}

/**
 * The first capture `color` makes (within the first `maxIndex + 1` plies of
 * the line) that leaves them ahead on material once the opponent has
 * answered — so an even trade doesn't count, but a capture that sets up a
 * win a move later does.
 */
function firstWin(steps: Step[], baselineFen: string, color: Color, maxIndex: number): Win | null {
  for (let i = 0; i < steps.length && i <= maxIndex; i++) {
    const step = steps[i]
    if (step.color !== color || !step.captured) continue
    const settled = steps[Math.min(i + 1, steps.length - 1)]
    const net = gainSince(baselineFen, settled.fen, color)
    if (net >= 1) return { index: i, step, net }
  }
  return null
}

function gainPhrase(net: number, captured?: string): string {
  if (captured && PIECE_VALUES[captured] === net) return `a ${PIECE_NAMES[captured]}`
  if (net >= 9) return "a queen's worth of material"
  if (net >= 5) return "a rook's worth of material"
  if (net >= 3) return 'a piece'
  if (net === 2) return 'material'
  return 'a pawn'
}

export interface MoveFacts {
  /** What goes wrong (bad moves) or what the move achieves (best moves). */
  headline?: string
  /** Why the engine's move was better, when the engine's line shows it. */
  bestReason?: string
  /** The named pattern behind a bad move, when one was confirmed. */
  motif?: MotifId
  /** The mate the move allows (if any) is a back-rank mate. */
  backRankMate?: boolean
  /** Where the opponent's very next move takes one of your pieces. */
  threatSquare?: string
}

interface FactInput {
  san: string
  color: Color
  fenBefore?: string
  /** Engine's best move at the position before this one, and its line. */
  bestMove?: string
  bestLine?: string[]
  /** The mover's own mate distance in the position before (positive = mover mates), if any. */
  moverMateBefore?: number
  /** The engine's predicted line after the move being judged (the opponent's punishment). */
  replyLine?: string[]
  isBadMove: boolean
}

interface Target {
  type: string
  square: string
}

/**
 * The pieces a just-moved piece attacks that make it a fork: at least two
 * enemy pieces (not pawns) that are the king, worth more than the attacker,
 * or unprotected. `step` is the move that landed the forking piece.
 */
function forkTargets(step: Step): Target[] {
  let chess: Chess
  try {
    chess = new Chess(step.fen)
  } catch {
    return []
  }
  const enemy: Color = step.color === 'w' ? 'b' : 'w'
  const attackerValue = PIECE_VALUES[step.piece]
  const targets: Target[] = []
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy || piece.type === 'p') continue
      if (!chess.attackers(piece.square, step.color).includes(step.to as Square)) continue
      const worthIt =
        piece.type === 'k' || PIECE_VALUES[piece.type] > attackerValue || chess.attackers(piece.square, enemy).length === 0
      if (worthIt) targets.push({ type: piece.type, square: piece.square })
    }
  }
  return targets.length >= 2 ? targets : []
}

/** "the queen on d8 and the rook on f8" — `owner` is "{my}" (see voice.ts) or "the". */
function describeTargets(targets: Target[], owner: string): string {
  // King first (it's a check), then most valuable.
  const rank = (t: Target) => (t.type === 'k' ? 100 : PIECE_VALUES[t.type])
  const parts = [...targets].sort((a, b) => rank(b) - rank(a)).map((t) => `${owner} ${PIECE_NAMES[t.type]} on ${t.square}`)
  return parts.length === 2 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * A fork is only named when the engine's line shows it paying off: the
 * forking move is `steps[forkIndex]` and the capture at `win` takes one of
 * the forked pieces.
 */
function confirmedFork(steps: Step[], forkIndex: number, win: Win | null): Target[] {
  if (!win || !steps[forkIndex]) return []
  const targets = forkTargets(steps[forkIndex])
  return targets.some((t) => t.square === win.step.to) ? targets : []
}

/**
 * Is this checkmating move a back-rank mate: a rook or queen mating along
 * the king's back rank, with the king boxed in by its own pieces?
 */
function isBackRankMate(step: Step): boolean {
  if (!step.san.endsWith('#') || (step.piece !== 'r' && step.piece !== 'q')) return false
  let chess: Chess
  try {
    chess = new Chess(step.fen)
  } catch {
    return false
  }
  const matedColor: Color = step.color === 'w' ? 'b' : 'w'
  const backRank = matedColor === 'w' ? '1' : '8'
  if (step.to[1] !== backRank) return false
  const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color === matedColor)
  if (!king || king.square[1] !== backRank) return false
  const forward = matedColor === 'w' ? '2' : '7'
  const file = king.square.charCodeAt(0)
  for (const f of [file - 1, file, file + 1]) {
    const square = `${String.fromCharCode(f)}${forward}`
    if (f < 97 || f > 104) continue
    const occupant = chess.get(square as Square)
    if (!occupant || occupant.color !== matedColor) return false
  }
  return true
}

/** The first checkmating move `color` plays along `steps`, if any. */
function matingStep(steps: Step[], color: Color): Step | undefined {
  return steps.find((s) => s.color === color && s.san.endsWith('#'))
}

/** The opponent's first profitable capture along the line after the played move. */
function punishment(input: FactInput): { win: Win; line: Step[] } | null {
  const { fenBefore, san, color, replyLine } = input
  if (!fenBefore || !replyLine) return null
  const line = playLine(fenBefore, [san, ...replyLine], 5)
  if (line.length < 2) return null
  const opponent: Color = color === 'w' ? 'b' : 'w'
  // Only the opponent's captures at plies 1 and 3 (the reply and the move
  // after your next one) — beyond that the line is too speculative to name.
  const win = firstWin(line, fenBefore, opponent, 3)
  return win ? { win, line } : null
}

/** Is there a `type` piece of `color` on `square` in `fen`? */
function stillThere(fen: string, square: string, type: string, color: Color): boolean {
  try {
    const piece = new Chess(fen).get(square as Square)
    return !!piece && piece.type === type && piece.color === color
  } catch {
    return false
  }
}

/** Why a piece that gets taken was easy to take: nothing guarded it, or a lesser piece attacked it. */
function whyTaken(line: Step[], win: Win): { clause: string; motif: MotifId } | null {
  const victim = win.step.captured!
  const capturer = win.step
  if (PIECE_VALUES[capturer.piece] < PIECE_VALUES[victim]) {
    return { clause: `, since a ${PIECE_NAMES[capturer.piece]} was attacking it`, motif: 'attacked-by-cheaper-piece' }
  }
  // Guarded or not is judged in the position after the played move, before the reply.
  let chess: Chess
  try {
    chess = new Chess(line[0].fen)
  } catch {
    return null
  }
  const mover = capturer.color === 'w' ? 'b' : 'w'
  if (chess.attackers(capturer.to as Square, mover).length === 0) {
    return { clause: ', which had no protection', motif: 'undefended-piece' }
  }
  return null
}

export function moveFacts(input: FactInput): MoveFacts {
  const { san, color, fenBefore, bestMove, bestLine, moverMateBefore } = input
  const facts: MoveFacts = {}
  if (!fenBefore) return facts

  const punished = input.isBadMove ? punishment(input) : null
  if (punished) {
    const { win, line } = punished
    const piece = PIECE_NAMES[win.step.captured!]
    // Down by less than the piece taken means you got something back (a
    // trade that came out worse), so don't say the piece was simply lost.
    const behind = win.net < PIECE_VALUES[win.step.captured!] ? ', and {me} come out behind' : ''
    const fork = win.index === 3 ? confirmedFork(line, 1, win) : []
    if (fork.length) {
      facts.headline = `${line[1].san} forks ${describeTargets(fork, '{my}')}.`
      facts.motif = 'fork'
    } else if (win.index === 1) {
      facts.threatSquare = win.step.to
      const why = whyTaken(line, win)
      facts.headline = `${win.step.san} takes {my} ${piece} on ${win.step.to}${why?.clause ?? behind}.`
      if (why) facts.motif = why.motif
    } else if (stillThere(line[0].fen, win.step.to, win.step.captured!, color)) {
      facts.headline = `{Opp} can take {my} ${piece} on ${win.step.to} a couple of moves later (${win.step.san})${behind}.`
    } else {
      // The piece isn't on that square yet — it gets there during the line
      // (e.g. a capture that's then recaptured) — so show the moves instead.
      const sequence = line.slice(1, win.index + 1).map((step) => step.san).join(' ')
      facts.headline = `The likely continuation is ${sequence}, which leaves {opp} ahead.`
    }
  }

  if (input.isBadMove && input.replyLine) {
    const line = playLine(fenBefore, [san, ...input.replyLine], 9)
    const mate = matingStep(line, color === 'w' ? 'b' : 'w')
    if (mate && isBackRankMate(mate)) {
      facts.backRankMate = true
      facts.motif = 'back-rank-mate'
    }
  }

  if (!bestMove || bestMove === san || !bestLine) {
    // The engine's own pick: say what it achieves, if it wins something.
    if (!input.isBadMove && bestLine) {
      const steps = playLine(fenBefore, bestLine, 4)
      const win = firstWin(steps, fenBefore, color, 0)
      const forkWin = firstWin(steps, fenBefore, color, 2)
      const fork = confirmedFork(steps, 0, forkWin && forkWin.index === 2 ? forkWin : null)
      if (fork.length) {
        facts.headline = `${san} forks ${describeTargets(fork, 'the')}.`
      } else if (win) {
        // A plain capture of equal value may just be a recapture, so call it
        // "takes", not "wins".
        const verb = PIECE_VALUES[win.step.captured!] === win.net ? 'takes' : 'wins'
        facts.headline = `${san} ${verb} ${gainPhrase(win.net, win.step.captured)}.`
      }
    }
    return facts
  }

  const steps = playLine(fenBefore, bestLine, 8)
  if (steps.length === 0) return facts

  const bestMate = matingStep(steps, color)
  const backRank = !!bestMate && isBackRankMate(bestMate)
  if (steps[0].san.endsWith('#')) {
    facts.bestReason = `${bestMove} was ${backRank ? 'a back-rank ' : ''}checkmate.`
    facts.motif ??= 'missed-mate'
  } else if (moverMateBefore !== undefined && moverMateBefore > 0) {
    facts.bestReason = `${bestMove} starts a forced ${backRank ? 'back-rank mate' : 'checkmate'} in ${moverMateBefore}.`
    facts.motif ??= 'missed-mate'
  } else {
    const short = steps.slice(0, 4)
    const win = firstWin(short, fenBefore, color, 2)
    // Only worth saying when the move actually played came out behind it.
    const played = playLine(fenBefore, [san, ...(input.replyLine ?? [])], 4)
    const playedNet = played.length ? gainSince(fenBefore, played[played.length - 1].fen, color) : 0
    if (win && win.net - playedNet >= 1) {
      const fork = win.index === 2 ? confirmedFork(short, 0, win) : []
      if (fork.length) {
        facts.bestReason = `${bestMove} forks ${describeTargets(fork, 'the')}.`
        facts.motif ??= 'missed-fork'
      } else {
        facts.bestReason =
          win.index === 0
            ? `${bestMove} wins ${gainPhrase(win.net, win.step.captured)}.`
            : `${bestMove} sets up winning ${gainPhrase(win.net)} a couple of moves later.`
      }
    } else if (punished) {
      const lost = punished.win.step
      const best = steps[0]
      const attacker = punished.line[punished.win.index]
      if (best.from === lost.to && punished.win.index === 1) {
        facts.bestReason = `${bestMove} moves {my} ${PIECE_NAMES[lost.captured!]} out of danger.`
      } else if (best.to === attacker.from && best.captured) {
        facts.bestReason = `${bestMove} takes the ${PIECE_NAMES[best.captured]} that was attacking {meo}.`
      }
    }
  }
  return facts
}
