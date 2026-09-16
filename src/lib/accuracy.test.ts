// src/lib/accuracy.test.ts
import { describe, it, expect } from 'vitest'
import { computeAccuracy } from './accuracy'
import type { EvalResult } from '../types'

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

  it('gives low accuracy to a side that repeatedly blunders', () => {
    // ply 0, 2, 4 are White; the eval crashes after each of White's moves.
    const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7', 'Kd8']
    const evals = evalSeq([-500, -500, -1000, -1000, -1500, -1500])
    const { white } = computeAccuracy(moves, evals)
    expect(white).toBeLessThan(20)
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
})
