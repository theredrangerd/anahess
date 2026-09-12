// src/lib/chesscomApi.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchRecentGames } from './chesscomApi'

function mockGame(overrides: Partial<{ end_time: number }> = {}) {
  return {
    pgn: '1. e4 e5 *',
    url: 'https://www.chess.com/game/live/1',
    end_time: overrides.end_time ?? 1_700_000_000,
    time_control: '600',
    white: { username: 'alice', result: 'win' },
    black: { username: 'bob', result: 'checkmated' },
  }
}

describe('fetchRecentGames', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('fetches the current month archive and returns its games', async () => {
    const games = [mockGame()]
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ games }),
    }) as unknown as typeof fetch

    const result = await fetchRecentGames('alice', 1)

    expect(result).toHaveLength(1)
    expect(result[0].pgn).toBe('1. e4 e5 *')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('skips months that 404 (no games that month) without throwing', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    }) as unknown as typeof fetch

    const result = await fetchRecentGames('nobody', 1)

    expect(result).toEqual([])
  })

  it('throws on a non-404 error response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    }) as unknown as typeof fetch

    await expect(fetchRecentGames('alice', 1)).rejects.toThrow('500')
  })
})
