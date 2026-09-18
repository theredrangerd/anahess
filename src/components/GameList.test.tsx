import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { GameList } from './GameList'
import type { ChesscomGame, GameSummary } from '../types'

function game(overrides: Partial<ChesscomGame> = {}): ChesscomGame {
  return {
    pgn: '1. e4 e5 2. Nf3 *',
    url: 'https://chess.com/game/1',
    end_time: Date.UTC(2026, 7, 21, 12, 0, 0) / 1000,
    time_control: '600',
    white: { username: 'alice', result: 'win', rating: 1200 },
    black: { username: 'bob', result: 'checkmated', rating: 1150 },
    ...overrides,
  }
}

const noSummaries: Record<string, GameSummary | null> = {}
const noFlags: Record<string, string | null> = {}

function baseProps(overrides: Partial<Parameters<typeof GameList>[0]> = {}) {
  return {
    games: [game()],
    username: 'alice',
    selectedIndex: null,
    onSelect: vi.fn(),
    summaries: noSummaries,
    countryFlags: noFlags,
    favoriteIds: new Set<string>(),
    onToggleFavorite: vi.fn(),
    ...overrides,
  }
}

describe('GameList', () => {
  it("shows each player's rating, own outcome, and the move count", () => {
    render(<GameList {...baseProps()} />)

    expect(screen.getByText(/alice \(1200\)/)).toBeTruthy()
    expect(screen.getByText(/bob \(1150\)/)).toBeTruthy()
    expect(screen.getByText('Win')).toBeTruthy() // alice (white) won
    expect(screen.getByText('Loss')).toBeTruthy() // bob (black) lost
    expect(screen.getByText('3')).toBeTruthy() // move count from the PGN
  })

  it('omits the rating parenthetical when a rating is missing', () => {
    render(<GameList {...baseProps({ games: [game({ white: { username: 'alice', result: 'win' } })] })} />)
    expect(screen.getByText(/^alice$/)).toBeTruthy()
  })

  it('shows the time control shorthand and the natural-language date', () => {
    render(<GameList {...baseProps()} />)
    expect(screen.getByText(/10 \| 0/)).toBeTruthy()
    expect(screen.getByText('Aug 21, 2026')).toBeTruthy()
  })

  it('shows a country flag next to a player when one is provided', () => {
    render(<GameList {...baseProps({ countryFlags: { alice: '🇸🇬' } })} />)
    expect(screen.getByText('🇸🇬')).toBeTruthy()
  })

  it('shows accuracy figures when a summary is available, and "—" when it is not', () => {
    const summary: GameSummary = {
      blunders: 0,
      mistakes: 0,
      inaccuracies: 0,
      summaryText: 'Clean game!',
      accuracy: { white: 94.3, black: 87.1 },
    }
    render(<GameList {...baseProps({ summaries: { 'https://chess.com/game/1': summary } })} />)
    expect(screen.getByText('94.3%')).toBeTruthy()
    expect(screen.getByText('87.1%')).toBeTruthy()
  })

  it('shows "—" for accuracy when the game has not been analyzed', () => {
    render(<GameList {...baseProps()} />)
    expect(screen.getAllByText('—')).toHaveLength(2) // one per player row
  })

  it('calls onSelect with the game\'s index when the Review button is clicked', () => {
    const onSelect = vi.fn()
    render(<GameList {...baseProps({ onSelect })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))
    expect(onSelect).toHaveBeenCalledWith(0)
  })

  it('calls onToggleFavorite with the game id when the favorite button is clicked', () => {
    const onToggleFavorite = vi.fn()
    render(<GameList {...baseProps({ onToggleFavorite })} />)
    fireEvent.click(screen.getByRole('button', { name: /favorite/i }))
    expect(onToggleFavorite).toHaveBeenCalledWith('https://chess.com/game/1')
  })

  it('shows a filled favorite button for a favorited game', () => {
    render(<GameList {...baseProps({ favoriteIds: new Set(['https://chess.com/game/1']) })} />)
    expect(screen.getByRole('button', { name: /favorite/i }).getAttribute('aria-pressed')).toBe('true')
  })

  it('filters to favorited games only when the favorites-only toggle is checked', () => {
    const games = [game({ url: 'https://chess.com/game/1' }), game({ url: 'https://chess.com/game/2' })]
    render(<GameList {...baseProps({ games, favoriteIds: new Set(['https://chess.com/game/2']) })} />)

    fireEvent.click(screen.getByRole('checkbox', { name: /favorites only/i }))

    expect(screen.getAllByRole('button', { name: 'Review' })).toHaveLength(1)
  })

  it("preserves each game's original index when selecting from a favorites-filtered list", () => {
    const onSelect = vi.fn()
    const games = [game({ url: 'https://chess.com/game/1' }), game({ url: 'https://chess.com/game/2' })]
    render(
      <GameList {...baseProps({ games, favoriteIds: new Set(['https://chess.com/game/2']), onSelect })} />
    )

    fireEvent.click(screen.getByRole('checkbox', { name: /favorites only/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Review' }))

    expect(onSelect).toHaveBeenCalledWith(1) // game/2 is index 1 in the original games array
  })

  it('shows an empty state when there are no games at all', () => {
    render(<GameList {...baseProps({ games: [] })} />)
    expect(screen.getByText('No recent games found.')).toBeTruthy()
  })
})
