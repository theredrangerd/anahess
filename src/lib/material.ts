// src/lib/material.ts
// Standard-value material counting from a FEN, used by coachingEngine.ts to
// tell a "brilliant" sacrifice (material given up, position holds, a real
// alternative existed) apart from a "blunder" (material given up for
// nothing) — both cases start from the same signal, a real material drop
// between the position right before the move and two plies later.

import { Chess } from 'chess.js'

const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** Net material value (mover's pieces minus the opponent's) on a FEN's board. */
export function materialBalance(fen: string, color: 'w' | 'b'): number {
  const board = fen.split(' ')[0]
  let balance = 0
  for (const ch of board) {
    const value = PIECE_VALUES[ch.toLowerCase()]
    if (value === undefined) continue // digits (empty-square counts) and '/' rank separators
    const isWhitePiece = ch === ch.toUpperCase()
    const isMoverPiece = isWhitePiece === (color === 'w')
    balance += isMoverPiece ? value : -value
  }
  return balance
}

// At least a minor piece's worth, net — small captures/trades shouldn't
// read as a "sacrifice".
const SACRIFICE_THRESHOLD = 3

/**
 * Did the mover's material position get worse by at least a minor piece's
 * worth between right before their move and two plies later (after the
 * opponent's actual reply)? A sac like Qxh7+ still has the queen on the
 * board immediately after it's played — the material deficit only shows up
 * once the opponent's reply (the recapture) is on the board, so this
 * compares across the move pair rather than just this one move. Uses the
 * actual next move played in the game as the "reply", not a hypothetical
 * best response — a reasonable proxy, but means a sac whose payoff isn't
 * visible until further down the line won't be detected.
 */
export function isMaterialSacrifice(
  fenBefore: string | undefined,
  fenAfterReply: string | undefined,
  color: 'w' | 'b'
): boolean {
  if (!fenBefore || !fenAfterReply) return false
  const before = materialBalance(fenBefore, color)
  const after = materialBalance(fenAfterReply, color)
  return before - after >= SACRIFICE_THRESHOLD
}

/**
 * The most material (net) `color` is down versus `fenBefore`, sampled at
 * each of `plyPoints` plies into `line` (UCI moves) played out from
 * `fenStart`. Used with the engine's predicted line to see material lost a
 * few moves later — e.g. a rook that only falls after an intervening check,
 * which the opponent's single actual reply can't show. Points the line
 * doesn't reach (too short, or an illegal move) are skipped; 0 if none are.
 */
export function maxMaterialLossAlongLine(
  fenBefore: string,
  fenStart: string,
  line: string[],
  color: 'w' | 'b',
  plyPoints: number[]
): number {
  const start = materialBalance(fenBefore, color)
  let worst = 0
  let chess: Chess
  try {
    chess = new Chess(fenStart)
  } catch {
    return 0
  }
  const lastPoint = Math.max(...plyPoints)
  for (let ply = 1; ply <= Math.min(lastPoint, line.length); ply++) {
    const uci = line[ply - 1]
    try {
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined })
    } catch {
      break
    }
    if (plyPoints.includes(ply)) worst = Math.max(worst, start - materialBalance(chess.fen(), color))
  }
  return worst
}
