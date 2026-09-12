import { describe, it, expect } from 'vitest'
import { coachGame } from './coachingEngine'
import type { EvalResult } from '../types'

function evalSeq(cps: number[]): EvalResult[] {
  return cps.map((evalCp) => ({ evalCp, bestMove: 'e4' }))
}

describe('coachGame', () => {
  it('tags the first 8 plies as book with no commentary', () => {
    const moves = Array(8).fill('e4')
    const evals = evalSeq(Array(8).fill(20))
    const { coachedMoves } = coachGame(moves, evals)

    for (const m of coachedMoves) {
      expect(m.tag).toBe('book')
      expect(m.explanation).toBe('')
    }
  })

  it('tags a ~300cp swing after book as a blunder', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -280]) // swing from +20 to -280 = 300cp loss for White
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('blunder')
    expect(coachedMoves[9].explanation.length).toBeGreaterThan(0)
    expect(summary.blunders).toBe(1)
  })

  it('tags a ~150cp swing after book as a mistake', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -130])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('mistake')
    expect(summary.mistakes).toBe(1)
  })

  it('tags a ~70cp swing after book as an inaccuracy', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -50])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('inaccuracy')
    expect(summary.inaccuracies).toBe(1)
  })

  it('tags a move matching the best move as best/good with no penalty', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), 25])
    const { coachedMoves } = coachGame(moves, evals)

    expect(['best', 'good']).toContain(coachedMoves[9].tag)
  })

  it('produces an encouraging summary mentioning blunder count', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), -280])
    const { summary } = coachGame(moves, evals)

    expect(summary.summaryText).toMatch(/1 blunder/i)
  })
})
