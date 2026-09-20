import { describe, it, expect } from 'vitest'
import { evalBarFillPercent, evalBarLabel, checkmatedKingSquare } from './evalBar'

describe('evalBarFillPercent', () => {
  it('returns 50 (even split) for an exactly equal position', () => {
    expect(evalBarFillPercent({ evalCp: 0, bestMove: 'e4' })).toBe(50)
  })

  it('returns more than 50 when White is better', () => {
    expect(evalBarFillPercent({ evalCp: 150, bestMove: 'e4' })).toBeGreaterThan(50)
  })

  it('returns less than 50 when Black is better', () => {
    expect(evalBarFillPercent({ evalCp: -150, bestMove: 'e4' })).toBeLessThan(50)
  })

  it('approaches but never reaches 100 for a huge White advantage', () => {
    const percent = evalBarFillPercent({ evalCp: 2000, bestMove: 'e4' })
    expect(percent).toBeLessThan(100)
    expect(percent).toBeGreaterThan(95)
  })

  it('is symmetric around 50 for equal-magnitude opposite evals', () => {
    const white = evalBarFillPercent({ evalCp: 220, bestMove: 'e4' })
    const black = evalBarFillPercent({ evalCp: -220, bestMove: 'e4' })
    expect(white - 50).toBeCloseTo(50 - black)
  })

  it('pins to 100 for a forced mate for White', () => {
    expect(evalBarFillPercent({ evalCp: 0, bestMove: 'e4', mate: 3 })).toBe(100)
  })

  it('pins to 0 for a forced mate for Black', () => {
    expect(evalBarFillPercent({ evalCp: 0, bestMove: 'e4', mate: -3 })).toBe(0)
  })

  it('defaults to 50 (neutral) when there is no eval yet', () => {
    expect(evalBarFillPercent(undefined)).toBe(50)
  })

  it('goes fully White when White delivered checkmate, even though the engine\'s "mate 0" score is sign-ambiguous', () => {
    // Position after 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7# (Scholar's mate).
    // The engine reports "score mate 0" for an already-checkmated position,
    // which normalizeToWhitePerspective negates to -0 for Black-to-move
    // positions — and -0 > 0 is just as false as 0 > 0, so the naive
    // mate-sign check always read this as a Black win regardless of who
    // actually delivered the mate. Checking board state directly sidesteps
    // that ambiguity entirely.
    const fenAfterScholarsMate = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
    expect(evalBarFillPercent({ evalCp: -0, bestMove: '', mate: -0 }, fenAfterScholarsMate)).toBe(100)
  })

  it('goes fully Black when Black delivered checkmate', () => {
    // Fool's mate: 1.f3 e5 2.g4 Qh4#.
    const fenAfterFoolsMate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    expect(evalBarFillPercent({ evalCp: 0, bestMove: '', mate: 0 }, fenAfterFoolsMate)).toBe(0)
  })
})

describe('evalBarLabel', () => {
  it('formats a White edge with a leading "+" and one decimal place', () => {
    expect(evalBarLabel({ evalCp: 140, bestMove: 'e4' })).toBe('+1.4')
  })

  it('formats a Black edge with a leading "-" and one decimal place', () => {
    expect(evalBarLabel({ evalCp: -230, bestMove: 'e4' })).toBe('-2.3')
  })

  it('formats dead equal as "+0.0"', () => {
    expect(evalBarLabel({ evalCp: 0, bestMove: 'e4' })).toBe('+0.0')
  })

  it('formats a forced mate for White as "M<n>"', () => {
    expect(evalBarLabel({ evalCp: 0, bestMove: 'e4', mate: 3 })).toBe('M3')
  })

  it('formats a forced mate for Black as "M<n>" (magnitude only, side is shown by bar fill)', () => {
    expect(evalBarLabel({ evalCp: 0, bestMove: 'e4', mate: -3 })).toBe('M3')
  })

  it('is blank when there is no eval yet', () => {
    expect(evalBarLabel(undefined)).toBe('')
  })

  it('shows "1-0" when White delivered checkmate', () => {
    const fenAfterScholarsMate = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
    expect(evalBarLabel({ evalCp: -0, bestMove: '', mate: -0 }, fenAfterScholarsMate)).toBe('1-0')
  })

  it('shows "0-1" when Black delivered checkmate', () => {
    const fenAfterFoolsMate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    expect(evalBarLabel({ evalCp: 0, bestMove: '', mate: 0 }, fenAfterFoolsMate)).toBe('0-1')
  })
})

describe('checkmatedKingSquare', () => {
  it('returns the mated king\'s square for Black getting checkmated', () => {
    // Scholar's mate: Black's king on e8 is checkmated.
    const fenAfterScholarsMate = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
    expect(checkmatedKingSquare(fenAfterScholarsMate)).toBe('e8')
  })

  it('returns the mated king\'s square for White getting checkmated', () => {
    // Fool's mate: White's king on e1 is checkmated.
    const fenAfterFoolsMate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    expect(checkmatedKingSquare(fenAfterFoolsMate)).toBe('e1')
  })

  it('returns null for a non-checkmate position', () => {
    expect(checkmatedKingSquare('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBeNull()
  })

  it('returns null when there is no fen', () => {
    expect(checkmatedKingSquare(undefined)).toBeNull()
  })
})
