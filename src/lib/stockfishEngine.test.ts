import { describe, it, expect } from 'vitest'
import { uciToSan } from './stockfishEngine'

// Mirrors the parsing logic in evaluateFen — kept as a small pure helper
// so it's unit-testable without a real worker.
function parseUciLines(lines: string[]): { evalCp: number; bestMove: string; mate?: number } {
  let evalCp = 0
  let mate: number | undefined
  for (const line of lines) {
    const cpMatch = line.match(/score cp (-?\d+)/)
    const mateMatch = line.match(/score mate (-?\d+)/)
    if (cpMatch) evalCp = Number(cpMatch[1])
    if (mateMatch) mate = Number(mateMatch[1])
  }
  const bestLine = lines.find((l) => l.startsWith('bestmove'))
  const bestMove = bestLine?.split(' ')[1] ?? ''
  return { evalCp, bestMove, mate }
}

describe('parseUciLines', () => {
  it('extracts centipawn eval and best move', () => {
    const result = parseUciLines(['info depth 12 score cp 35 pv e2e4', 'bestmove e2e4'])
    expect(result.evalCp).toBe(35)
    expect(result.bestMove).toBe('e2e4')
    expect(result.mate).toBeUndefined()
  })

  it('extracts a mate score', () => {
    const result = parseUciLines(['info depth 12 score mate 3 pv e2e4', 'bestmove e2e4'])
    expect(result.mate).toBe(3)
  })
})

describe('uciToSan', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  it('converts a simple pawn push to SAN', () => {
    expect(uciToSan(startFen, 'e2e4')).toBe('e4')
  })

  it('converts a knight development move to SAN', () => {
    expect(uciToSan(startFen, 'g1f3')).toBe('Nf3')
  })

  it('converts a promotion move to SAN', () => {
    // White pawn on e7 ready to promote, both kings clear of e8.
    const promotionFen = '7k/4P3/8/8/8/8/8/4K3 w - - 0 1'
    expect(uciToSan(promotionFen, 'e7e8q')).toBe('e8=Q+')
  })

  it('falls back to the raw UCI string for an illegal move rather than throwing', () => {
    expect(uciToSan(startFen, 'e2e5')).toBe('e2e5')
  })

  it('falls back to the raw UCI string for a malformed/short move', () => {
    expect(uciToSan(startFen, '')).toBe('')
    expect(uciToSan(startFen, 'e2')).toBe('e2')
  })
})
