import { describe, it, expect } from 'vitest'
import { evalBarFillPercent, evalBarLabel } from './evalBar'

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
})
