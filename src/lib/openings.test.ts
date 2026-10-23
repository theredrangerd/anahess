import { describe, it, expect } from 'vitest'
import { identifyOpening, isKnownOpeningLine } from './openings'

describe('identifyOpening', () => {
  it('returns undefined for an empty move list', () => {
    expect(identifyOpening([])).toBeUndefined()
  })

  it('returns undefined when the very first move is not in the book', () => {
    expect(identifyOpening(['a4'])).toBeUndefined()
  })

  it('names a short, generic opening from just the first move', () => {
    expect(identifyOpening(['e4'])?.name).toBe("King's Pawn Opening")
  })

  it('picks the longest matching entry rather than a shorter generic one', () => {
    // Both ['e4'] and ['e4','e5'] are in the book; the 2-ply line should win.
    const result = identifyOpening(['e4', 'e5'])
    expect(result?.name).toBe("King's Pawn Game")
  })

  it('names a deep, specific variation when the game follows it exactly', () => {
    const najdorf = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']
    expect(identifyOpening(najdorf)?.name).toBe('Sicilian Defense: Najdorf Variation')
  })

  it('falls back to a shallower book entry once the game leaves the deep line', () => {
    // Same first 6 plies as the Najdorf fixture, then a divergent 7th move that
    // isn't in any deeper book entry -> should fall back to plain Sicilian.
    const moves = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nc6']
    expect(identifyOpening(moves)?.name).toBe('Sicilian Defense')
  })

  it('still names the opening when the game continues well past the book entry', () => {
    // Real games run long after the book move; matching only needs a prefix.
    const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6']
    expect(identifyOpening(moves)?.name).toBe('Ruy Lopez: Closed Variation')
  })

  it('includes an ECO code when confidently known', () => {
    expect(identifyOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])?.eco).toBe('C50')
  })

  it('omits the ECO code rather than guessing when none is set', () => {
    expect(identifyOpening(['e4'])?.eco).toBeUndefined()
  })

  it('distinguishes openings that only diverge on a later move', () => {
    // Italian Game vs. Ruy Lopez share the first four plies.
    expect(identifyOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])?.name).toBe('Italian Game')
    expect(identifyOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])?.name).toBe('Ruy Lopez')
  })
})

describe('isKnownOpeningLine', () => {
  it('is true for any prefix of a named line, including the full line', () => {
    expect(isKnownOpeningLine(['e4'])).toBe(true)
    expect(isKnownOpeningLine(['e4', 'e5', 'Nf3', 'f5'])).toBe(true)
  })

  it('is false once the moves leave every named line', () => {
    expect(isKnownOpeningLine(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6'])).toBe(false)
  })

  it('is false for no moves', () => {
    expect(isKnownOpeningLine([])).toBe(false)
  })
})
