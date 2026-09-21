import { describe, it, expect } from 'vitest'
import { materialBalance, isMaterialSacrifice } from './material'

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
