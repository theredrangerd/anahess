import { describe, it, expect } from 'vitest'
import { materialBalance, isMaterialSacrifice, maxMaterialLossAlongLine } from './material'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
// Same as START_FEN but White's queen is gone (as if it had just been recaptured).
const WHITE_QUEEN_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1'
// Same as START_FEN but Black's queen is gone instead.
const BLACK_QUEEN_GONE_FEN = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('materialBalance', () => {
  it('is 0 for either color on the starting position (equal material)', () => {
    expect(materialBalance(START_FEN, 'w')).toBe(0)
    expect(materialBalance(START_FEN, 'b')).toBe(0)
  })

  it('is negative for the color missing a queen', () => {
    expect(materialBalance(WHITE_QUEEN_GONE_FEN, 'w')).toBe(-9)
    expect(materialBalance(WHITE_QUEEN_GONE_FEN, 'b')).toBe(9)
  })

  it('ignores the side-to-move/castling/etc. FEN fields, only reads the board', () => {
    const differentTrailer = START_FEN.replace('w KQkq - 0 1', 'b - - 12 34')
    expect(materialBalance(differentTrailer, 'w')).toBe(0)
  })
})

describe('isMaterialSacrifice', () => {
  it('is false when either FEN is missing', () => {
    expect(isMaterialSacrifice(undefined, WHITE_QUEEN_GONE_FEN, 'w')).toBe(false)
    expect(isMaterialSacrifice(START_FEN, undefined, 'w')).toBe(false)
  })

  it('is false when material is unchanged', () => {
    expect(isMaterialSacrifice(START_FEN, START_FEN, 'w')).toBe(false)
  })

  it('is true when the mover is down a queen by the later position', () => {
    expect(isMaterialSacrifice(START_FEN, WHITE_QUEEN_GONE_FEN, 'w')).toBe(true)
  })

  it('is false when it is the OPPONENT who lost material, not the mover', () => {
    // Black's queen disappearing is good news for White, not a White sacrifice.
    expect(isMaterialSacrifice(START_FEN, BLACK_QUEEN_GONE_FEN, 'w')).toBe(false)
  })

  it('is false for a small trade below the sacrifice threshold', () => {
    // Both sides down a pawn nets to zero for the mover -> not a sacrifice.
    const bothDownAPawn = 'rnbqkbnr/ppppppp1/8/8/8/8/PPPPPPP1/RNBQKBNR w KQkq - 0 1'
    expect(isMaterialSacrifice(START_FEN, bothDownAPawn, 'w')).toBe(false)
  })
})

describe('maxMaterialLossAlongLine', () => {
  // Real game, 11.Re1?: the engine's line after it is ...Bxf2+ Kh1 Bxe1 — the rook only
  // falls on the 4th ply, after a check, which a 2-ply window can't see.
  const BEFORE_RE1 = 'r1bq3r/pppp1Bkp/2n5/2b5/4n3/1Q3N2/P4PPP/RN3RK1 w - - 0 11'
  const AFTER_RE1 = 'r1bq3r/pppp1Bkp/2n5/2b5/4n3/1Q3N2/P4PPP/RN2R1K1 b - - 1 11'
  const RE1_LINE = ['c5f2', 'g1h1', 'f2e1', 'b1a3', 'e1b4', 'f7d5', 'e4c5', 'b3b2']

  it('takes the worst point along the line, reaching past the first reply', () => {
    expect(maxMaterialLossAlongLine(BEFORE_RE1, AFTER_RE1, RE1_LINE, 'w', [2])).toBe(1)
    expect(maxMaterialLossAlongLine(BEFORE_RE1, AFTER_RE1, RE1_LINE, 'w', [2, 4])).toBe(6)
  })

  it('skips points the line does not reach, and is 0 when none are reached', () => {
    expect(maxMaterialLossAlongLine(BEFORE_RE1, AFTER_RE1, RE1_LINE.slice(0, 3), 'w', [2, 4])).toBe(1)
    expect(maxMaterialLossAlongLine(BEFORE_RE1, AFTER_RE1, [], 'w', [2, 4])).toBe(0)
  })

  it('stops at an illegal move rather than throwing', () => {
    expect(maxMaterialLossAlongLine(BEFORE_RE1, AFTER_RE1, ['c5f2', 'a1a8', 'f2e1', 'b1a3'], 'w', [2, 4])).toBe(0)
  })

  it('counts a net loss, crediting material won back along the way', () => {
    // Fork: after Kd2 Nxa1 Rxa1 White has lost a rook but taken the knight back — net 2.
    const FORK = '2b3k1/ppp2ppp/8/8/8/8/2n2PPP/R3K2R w - - 0 1'
    expect(maxMaterialLossAlongLine(FORK, FORK, ['e1d2', 'c2a1', 'h1a1', 'g8f8'], 'w', [3])).toBe(2)
  })
})
