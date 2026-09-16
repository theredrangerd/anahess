// src/lib/gameParser.test.ts
import { describe, it, expect } from 'vitest'
import { parseGame, pgnMoveCount } from './gameParser'

const SAMPLE_PGN = `[Event "Live Chess"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[Date "2026.09.01"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`

describe('parseGame', () => {
  it('parses moves, per-ply FEN, and metadata from a valid PGN', () => {
    const parsed = parseGame(SAMPLE_PGN)

    expect(parsed).not.toBeNull()
    expect(parsed!.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])
    expect(parsed!.fenAtPly).toHaveLength(6)
    expect(parsed!.fenAtPly[0]).toContain('4P3')
    expect(parsed!.metadata).toEqual({
      white: 'alice',
      black: 'bob',
      result: '1-0',
      date: '2026.09.01',
    })
  })

  it('returns null for an unparseable/malformed PGN', () => {
    expect(parseGame('this is not a pgn')).toBeNull()
  })

  it('returns null for a game with headers but no moves (aborted game)', () => {
    const abortedPgn = `[Event "Live Chess"]
[White "alice"]
[Black "bob"]
[Result "*"]
[Date "2026.09.01"]

*`
    expect(parseGame(abortedPgn)).toBeNull()
  })
})

describe('pgnMoveCount', () => {
  it('counts the plies in a valid PGN', () => {
    expect(pgnMoveCount('1. e4 e5 2. Nf3 *')).toBe(3)
  })

  it('returns 0 for an unparseable PGN', () => {
    expect(pgnMoveCount('not a pgn')).toBe(0)
  })

  it('returns 0 for a PGN with headers but no moves', () => {
    expect(pgnMoveCount('[Event "Aborted"]\n*')).toBe(0)
  })
})
