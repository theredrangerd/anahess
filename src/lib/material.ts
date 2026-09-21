// src/lib/material.ts
// Standard-value material counting from a FEN, used by coachingEngine.ts to
// detect "brilliant" sacrifices — a move that gives up material yet the
// position holds, which raw centipawn-loss bucketing alone can't tell apart
// from a plain blunder (both show as "engine liked this move" from eval
// alone; the difference is the mover deliberately gave up material for it).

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
