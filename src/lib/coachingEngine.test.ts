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

  it('tags a ~300cp swing after book as a blunder (White move, eval drops)', () => {
    // ply 8 is even -> White to move. Eval drops from +20 to -280 = 300cp loss for White.
    // Played move ('Nf3') differs from bestMove ('e4') so the loss-based bucketing applies.
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('blunder')
    expect(coachedMoves[8].explanation.length).toBeGreaterThan(0)
    expect(summary.blunders).toBe(1)
  })

  it('tags a ~150cp swing after book as a mistake (White move, eval drops)', () => {
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -130, -130])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('mistake')
    expect(summary.mistakes).toBe(1)
  })

  it('tags a ~70cp swing after book as an inaccuracy (White move, eval drops)', () => {
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -50, -50])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('inaccuracy')
    expect(summary.inaccuracies).toBe(1)
  })

  it('tags a move matching the best move as best/good with no penalty', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), 25])
    const { coachedMoves } = coachGame(moves, evals)

    expect(['best', 'good']).toContain(coachedMoves[9].tag)
  })

  it('tags the exact engine best move as best', () => {
    const moves = [...Array(9).fill('e4'), 'e4'] // ply 9's played move matches bestMove ('e4')
    const evals = evalSeq([...Array(9).fill(20), 25])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('best')
  })

  it('tags a small-loss move that differs from the engine best move as good, not best', () => {
    const moves = [...Array(9).fill('e4'), 'Nf3'] // played move differs from bestMove ('e4')
    const evals = evalSeq([...Array(9).fill(20), 25])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('good')
  })

  it('tags a Black move as a mistake/blunder when the eval rises after it (bad for Black)', () => {
    // ply 9 is odd -> Black to move. Eval rising in White's favor from +20 to +330 is a
    // 310cp loss for Black even though the White-perspective number went up. Played move
    // ('Nf3') differs from bestMove ('e4') so this exercises loss-based bucketing, not the
    // best-move shortcut.
    const moves = [...Array(9).fill('e4'), 'Nf3']
    const evals = evalSeq([...Array(9).fill(20), 330])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('blunder')
    expect(summary.blunders).toBe(1)
  })

  it('tags a Black move as good when the eval drops after it (good for Black)', () => {
    // ply 9 is odd -> Black to move. Eval dropping (better for Black) should not be penalized.
    // Played move differs from bestMove so this exercises loss-based bucketing.
    const moves = [...Array(9).fill('e4'), 'Nf3']
    const evals = evalSeq([...Array(9).fill(20), -100])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('good')
  })

  it('tags a move as a blunder when it allows a forced mate, regardless of centipawn swing', () => {
    const moves = Array(10).fill('e4')
    const cps = [...Array(9).fill(20), 25]
    const evals: EvalResult[] = cps.map((evalCp) => ({ evalCp, bestMove: 'e4' }))
    evals[9] = { evalCp: 25, bestMove: 'e4', mate: -3 }
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('blunder')
    expect(summary.blunders).toBe(1)
  })

  it('produces an encouraging summary mentioning blunder count', () => {
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const { summary } = coachGame(moves, evals)

    expect(summary.summaryText).toMatch(/1 blunder/i)
  })
})
