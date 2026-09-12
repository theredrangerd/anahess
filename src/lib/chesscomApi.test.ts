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
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ games }),
    }) as unknown as typeof fetch

    const result = await fetchRecentGames('alice', 1)

    expect(result).toHaveLength(1)
    expect(result[0].pgn).toBe('1. e4 e5 *')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('skips months that 404 (no games that month) without throwing', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    }) as unknown as typeof fetch

    const result = await fetchRecentGames('nobody', 1)

    expect(result).toEqual([])
  })

  it('throws on a non-404 error response', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    }) as unknown as typeof fetch

    await expect(fetchRecentGames('alice', 1)).rejects.toThrow('500')
  })

  it('fetches multiple months and returns games sorted by end_time descending', async () => {
    const game1 = mockGame({ end_time: 1_700_000_000 }) // older game from first month
    const game2 = mockGame({ end_time: 1_700_000_100 }) // newer game from second month

    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ games: [game1] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ games: [game2] }),
      }) as unknown as typeof fetch

    const result = await fetchRecentGames('alice', 2)

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result).toHaveLength(2)
    // Verify sort by end_time descending (most recent first)
    expect(result[0].end_time).toBe(1_700_000_100)
    expect(result[1].end_time).toBe(1_700_000_000)
  })
})
