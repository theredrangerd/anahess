import { describe, it, expect } from 'vitest'
import { outcomeForPlayer, describeTermination, playerColor, opponentUsername, formatGameDate } from './gameResult'
import type { ChesscomGame } from '../types'

function game(overrides: Partial<ChesscomGame> = {}): ChesscomGame {
  return {
    pgn: '1. e4 e5 *',
    url: 'https://chess.com/game/1',
    end_time: 0,
    time_control: '600',
    white: { username: 'alice', result: 'win' },
    black: { username: 'bob', result: 'checkmated' },
    ...overrides,
  }
}

describe('outcomeForPlayer', () => {
  it('returns "win" when the named player is white and white won', () => {
    expect(outcomeForPlayer(game(), 'alice')).toBe('win')
  })

  it('returns "loss" when the named player is black and black lost', () => {
    expect(outcomeForPlayer(game(), 'bob')).toBe('loss')
  })

  it('is case-insensitive when matching the username', () => {
    expect(outcomeForPlayer(game(), 'ALICE')).toBe('win')
  })

  it('returns "draw" when both sides have a draw result', () => {
    const drawn = game({
      white: { username: 'alice', result: 'stalemate' },
      black: { username: 'bob', result: 'stalemate' },
    })
    expect(outcomeForPlayer(drawn, 'alice')).toBe('draw')
    expect(outcomeForPlayer(drawn, 'bob')).toBe('draw')
  })

  it('returns null when the named player is in neither seat', () => {
    expect(outcomeForPlayer(game(), 'carol')).toBeNull()
  })
})

describe('describeTermination', () => {
  it('describes a checkmate win for white', () => {
    expect(describeTermination(game())).toBe('White won by checkmate')
  })

  it('describes a resignation win for black', () => {
    const g = game({
      white: { username: 'alice', result: 'resigned' },
      black: { username: 'bob', result: 'win' },
    })
    expect(describeTermination(g)).toBe('Black won by resignation')
  })

  it('describes a draw by agreement', () => {
    const g = game({
      white: { username: 'alice', result: 'agreed' },
      black: { username: 'bob', result: 'agreed' },
    })
    expect(describeTermination(g)).toBe('Draw by agreement')
  })

  it('describes a draw by stalemate', () => {
    const g = game({
      white: { username: 'alice', result: 'stalemate' },
      black: { username: 'bob', result: 'stalemate' },
    })
    expect(describeTermination(g)).toBe('Draw by stalemate')
  })

  it('describes a win on time', () => {
    const g = game({
      white: { username: 'alice', result: 'win' },
      black: { username: 'bob', result: 'timeout' },
    })
    expect(describeTermination(g)).toBe('White won by timeout')
  })
})

describe('playerColor', () => {
  it('returns "white" when the named player is white', () => {
    expect(playerColor(game(), 'alice')).toBe('white')
  })

  it('returns "black" when the named player is black', () => {
    expect(playerColor(game(), 'bob')).toBe('black')
  })

  it('is case-insensitive when matching the username', () => {
    expect(playerColor(game(), 'BOB')).toBe('black')
  })

  it('defaults to "white" when the named player is in neither seat', () => {
    expect(playerColor(game(), 'carol')).toBe('white')
  })
})

describe('opponentUsername', () => {
  it("returns black's username when the named player is white", () => {
    expect(opponentUsername(game(), 'alice')).toBe('bob')
  })

  it("returns white's username when the named player is black", () => {
    expect(opponentUsername(game(), 'bob')).toBe('alice')
  })
})

describe('formatGameDate', () => {
  it('formats an epoch-seconds timestamp as a natural-language date', () => {
    // Aug 21 2026, 12:00 UTC — noon avoids any local-timezone date-boundary shift.
    const epochSeconds = Date.UTC(2026, 7, 21, 12, 0, 0) / 1000
    expect(formatGameDate(epochSeconds)).toBe('Aug 21, 2026')
  })
})
