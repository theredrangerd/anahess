// src/lib/accuracy.test.ts
import { describe, it, expect } from 'vitest'
import { computeAccuracy } from './accuracy'
import type { EvalResult } from '../types'
import { CHECKMATE_CP } from './stockfishEngine'

function evalSeq(cps: number[]): EvalResult[] {
  return cps.map((evalCp) => ({ evalCp, bestMove: 'e4' }))
}

describe('computeAccuracy', () => {
  it('gives ~100 accuracy to both sides when the eval never moves', () => {
    const moves = Array(6).fill('e4')
    const evals = evalSeq(Array(6).fill(20))
    const { white, black } = computeAccuracy(moves, evals)
    expect(white).toBeCloseTo(100, 0)
    expect(black).toBeCloseTo(100, 0)
  })

  it('gives low accuracy to a side that blunders away a winning chance', () => {
    // One severe blunder from a dead-equal position: converted through the
    // real formula's win%-probability step, a swing this large (eval 0 ->
    // -900) costs the mover most of their win probability, so accuracy
    // should crash hard.
    const moves = ['Qxh7??']
    const evals = evalSeq([-900])
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBeLessThan(20)
  })

  it("doesn't compound accuracy loss further once a side is already thoroughly lost", () => {
    // ply 0, 2, 4 are White, each one worse than the last (-500, -1000,
    // -1500) — but per the real win%-probability-based formula, a position
    // that's already nearly lost has little win% left to give up, so
    // further "blunders" barely move the needle further. This matches real
    // Chess.com/Lichess accuracy behavior: one bad blunder tanks accuracy,
    // it doesn't keep crashing toward 0 just because the game stays lost.
    const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7', 'Kd8']
    const evals = evalSeq([-500, -500, -1000, -1000, -1500, -1500])
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBeGreaterThan(20)
    expect(white).toBeLessThan(60)
  })

  it('clamps accuracy at 100 even when a side gains rather than loses', () => {
    // Every White move improves things for White -> negative "loss" -> clamp at 100.
    const moves = ['e4', 'e5', 'Nf3', 'Nc6']
    const evals = evalSeq([50, 50, 400, 400])
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBe(100)
  })

  it('scores White and Black independently from the same interleaved move list', () => {
    // White plays perfectly (eval unchanged after White's moves); Black
    // blunders badly (eval swings hugely after Black's one move).
    const moves = ['e4', 'e5', 'Nf3', 'Nc6']
    const evals = evalSeq([20, 20, 20, 700])
    const { white, black } = computeAccuracy(moves, evals)
    expect(white).toBeGreaterThan(90)
    expect(black).toBeLessThan(50)
  })

  it("does not devastate the mating side's accuracy when Stockfish reports mate scores (no cp line)", () => {
    // A White mating sequence: once mate is found, Stockfish stops sending
    // `score cp` lines, so evalCp sits at a stale 0 for every remaining
    // ply while the real signal is in `mate` (White-perspective, per
    // EvalResult) — here counting down from mate-in-3 to mate delivered.
    // Before the fix, computeAccuracy read only evalCp (always 0 here), so
    // "loss" was tiny/zero and told you nothing useful; worse, in a real
    // game the pre-mate cp (already large) into stale-0 mate plies reads
    // as a huge swing AWAY from White. This asserts White's accuracy for
    // a clean forced mate stays high, not devastated.
    const moves = ['Qh5', 'g6', 'Qxg6']
    const evals: EvalResult[] = [
      { evalCp: 0, bestMove: 'Qh5', mate: 3 },
      { evalCp: 0, bestMove: 'g6', mate: 2 },
      { evalCp: 0, bestMove: 'Qxg6', mate: 1 },
    ]
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBeGreaterThan(90)
  })

  it("does not wreck the mating side's accuracy on the checkmating move itself", () => {
    // Real engine output: Scholar's mate. The mated position is reported as mate 0, which
    // has no sign — StockfishEngine resolves it into a decisive evalCp (Black is mated here).
    const moves = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']
    const evals: EvalResult[] = [
      { evalCp: 7, bestMove: 'e5' },
      { evalCp: 13, bestMove: 'Nf3' },
      { evalCp: 0, bestMove: 'Nf6' },
      { evalCp: 22, bestMove: 'Nf3' },
      { evalCp: -4, bestMove: 'Qf3' },
      { evalCp: 0, bestMove: 'Qxf7#', mate: 1 },
      { evalCp: CHECKMATE_CP, bestMove: '(none)', mate: 0 },
    ]
    const { white, black } = computeAccuracy(moves, evals)
    expect(white).toBeGreaterThan(90)
    expect(black).toBeLessThan(white)
  })

  it('still penalizes a move that hands the opponent a forced mate', () => {
    // White is comfortably ahead (+300) through ply 0-1, then blunders on
    // ply 2 into a forced mate FOR BLACK (mate negative = Black mates).
    // That must read as a severe loss for White, not a small one.
    const moves = ['a', 'b', 'Qxf7']
    const evals: EvalResult[] = [
      { evalCp: 300, bestMove: 'a' },
      { evalCp: 300, bestMove: 'b' },
      { evalCp: 0, bestMove: 'Kd8', mate: -2 },
    ]
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBeLessThan(50)
  })
})
