import { describe, it, expect } from 'vitest'
import { tryMove } from './chessMove'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('tryMove', () => {
  it('returns the resulting SAN and FEN for a legal move', () => {
    const result = tryMove(START_FEN, 'e2', 'e4')
    expect(result).not.toBeNull()
    expect(result?.san).toBe('e4')
    expect(result?.fen).toContain(' b ') // side to move flips to Black
  })

  it('returns null for an illegal move', () => {
    expect(tryMove(START_FEN, 'e2', 'e5')).toBeNull()
  })

  it('returns null for a move from an empty square', () => {
    expect(tryMove(START_FEN, 'e4', 'e5')).toBeNull()
  })

  it('auto-promotes a pawn reaching the last rank to a queen', () => {
    // Black king on b1 (not on a8's rank/file/diagonal) so promoting doesn't
    // also deliver check, keeping the expected SAN free of a trailing "+".
    const fen = '8/P7/8/8/8/8/8/1k2K3 w - - 0 1'
    const result = tryMove(fen, 'a7', 'a8')
    expect(result?.san).toBe('a8=Q')
  })
})
