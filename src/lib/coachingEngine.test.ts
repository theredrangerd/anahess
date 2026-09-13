import { describe, it, expect } from 'vitest'
import { coachGame, coachMove } from './coachingEngine'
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

  // The best-move comparison must consult evals[ply - 1].bestMove — the engine's
  // recommendation for the position BEFORE the move — not evals[ply].bestMove,
  // which is advice for the opponent's reply. These two tests deliberately give
  // evals[8] and evals[9] DIFFERENT bestMove values so the wrong index fails.
  it('tags the move as best when it matches the previous position\'s engine best move', () => {
    const moves = [...Array(9).fill('e4'), 'Bc4']
    const evals = evalSeq([...Array(9).fill(20), 25])
    evals[8] = { evalCp: 20, bestMove: 'Bc4' } // engine's advice AT ply 9
    evals[9] = { evalCp: 25, bestMove: 'Nf6' } // advice for the opponent's reply

    const { coachedMoves } = coachGame(moves, evals)
    expect(coachedMoves[9].tag).toBe('best')
  })

  it('does not tag the move as best when it only matches the following position\'s best move', () => {
    const moves = [...Array(9).fill('e4'), 'Nf6']
    const evals = evalSeq([...Array(9).fill(20), 25])
    evals[8] = { evalCp: 20, bestMove: 'Bc4' } // engine wanted Bc4 at ply 9
    evals[9] = { evalCp: 25, bestMove: 'Nf6' } // Nf6 is advice for the REPLY, not this move

    const { coachedMoves } = coachGame(moves, evals)
    expect(coachedMoves[9].tag).toBe('good')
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

  // `mate` is White-perspective (see EvalResult). "You handed the opponent a
  // forced mate" is therefore mate < 0 after a White move and mate > 0 after a
  // Black move — the direction depends on who just moved.
  it('tags a White move as a blunder when it leaves Black a forced mate (mate < 0)', () => {
    // ply 8 is even -> White just moved. evals[8] describes the position after it.
    const moves = Array(10).fill('e4')
    const evals: EvalResult[] = evalSeq([...Array(8).fill(20), 25, 25])
    evals[8] = { evalCp: 25, bestMove: 'e4', mate: -3 }
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('blunder')
    expect(summary.blunders).toBe(1)
  })

  it('tags a Black move as a blunder when it leaves White a forced mate (mate > 0)', () => {
    // ply 9 is odd -> Black just moved.
    const moves = Array(10).fill('e4')
    const evals: EvalResult[] = evalSeq([...Array(9).fill(20), 25])
    evals[9] = { evalCp: 25, bestMove: 'e4', mate: 3 }
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('blunder')
    expect(summary.blunders).toBe(1)
  })

  it('does not tag a blunder when the mover is the one delivering the forced mate', () => {
    // ply 8 (White just moved) with a White-perspective mate of +3 means WHITE
    // has the forced mate — that is a great move, not a blunder.
    const moves = Array(10).fill('e4')
    const evals: EvalResult[] = evalSeq([...Array(8).fill(20), 25, 25])
    evals[8] = { evalCp: 25, bestMove: 'e4', mate: 3 }
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).not.toBe('blunder')
    expect(summary.blunders).toBe(0)

    // ...and symmetrically for Black: mate < 0 after a Black move is Black mating.
    const blackEvals: EvalResult[] = evalSeq([...Array(9).fill(20), 25])
    blackEvals[9] = { evalCp: 25, bestMove: 'e4', mate: -3 }
    const black = coachGame(moves, blackEvals)
    expect(black.coachedMoves[9].tag).not.toBe('blunder')
  })

  it('varies the phrasing across multiple best-tagged moves instead of repeating one line', () => {
    // 6 moves, each matching the engine's recommended move at the prior ply -> all tagged 'best'.
    const moves = Array(6).fill('e4')
    const evals: EvalResult[] = evalSeq(Array(6).fill(20))
    const { coachedMoves } = coachGame([...Array(8).fill('e4'), ...moves], [...evalSeq(Array(8).fill(20)), ...evals])

    const bestExplanations = coachedMoves.filter((m) => m.tag === 'best').map((m) => m.explanation)
    expect(new Set(bestExplanations).size).toBeGreaterThan(1)
  })

  it('includes the approximate pawn loss in a blunder explanation', () => {
    // Same fixture as the "~300cp swing" blunder test above: 300cp = 3.0 pawns.
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[8].explanation).toContain('3.0')
  })

  it('explains a missed-mate blunder in terms of the forced mate, not a raw (and here near-zero) pawn swing', () => {
    // Same fixture as the "White move ... mate < 0" blunder test above — the
    // eval swing itself is tiny (20 -> 25), so a pawns-lost phrasing here
    // would misleadingly read as "about 0.0 pawns lost".
    const moves = Array(10).fill('e4')
    const evals: EvalResult[] = evalSeq([...Array(8).fill(20), 25, 25])
    evals[8] = { evalCp: 25, bestMove: 'e4', mate: -3 }
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[8].explanation).toContain('mate in 3')
    expect(coachedMoves[8].explanation).not.toContain('pawns lost')
  })

  it('produces an encouraging summary mentioning blunder count', () => {
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const { summary } = coachGame(moves, evals)

    expect(summary.summaryText).toMatch(/1 blunder/i)
  })
})

describe('coachMove', () => {
  // Exercises the single-move entry point used to coach a variation move
  // as it's played, outside a full-game batch (see App.tsx's analyze-as-
  // you-go path). Same tagging rules as coachGame, just called one move
  // at a time with an explicit "eval of the position before this move".
  it('tags a book-ply move with no commentary, even with no prevEval', () => {
    const move = coachMove(0, 'e4', undefined, { evalCp: 20, bestMove: 'e4' })
    expect(move).toEqual({ ply: 0, tag: 'book', explanation: '' })
  })

  it('tags a post-book move against an explicit prevEval the same way coachGame would', () => {
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'e4' }
    const currentEval: EvalResult = { evalCp: -280, bestMove: 'e4' }
    const move = coachMove(8, 'Nf3', prevEval, currentEval)

    expect(move.tag).toBe('blunder')
    expect(move.explanation).toContain('3.0')
  })

  it('tags a move matching prevEval.bestMove as best', () => {
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'Bc4' }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Nf6' }
    expect(coachMove(9, 'Bc4', prevEval, currentEval).tag).toBe('best')
  })
})
