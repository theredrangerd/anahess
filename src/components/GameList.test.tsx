import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GameList } from './GameList'
import type { ChesscomGame } from '../types'

function game(overrides: Partial<ChesscomGame> = {}): ChesscomGame {
  return {
    pgn: '1. e4 e5 *',
    url: 'https://chess.com/game/1',
    end_time: 0,
    time_control: '600',
    white: { username: 'alice', result: 'win', rating: 1200 },
    black: { username: 'bob', result: 'checkmated', rating: 1150 },
    ...overrides,
  }
}

describe('GameList', () => {
  it("shows each player's rating next to their name", () => {
    render(<GameList games={[game()]} username="alice" selectedIndex={null} onSelect={() => {}} />)

    expect(screen.getByText(/alice \(1200\)/)).toBeTruthy()
    expect(screen.getByText(/bob \(1150\)/)).toBeTruthy()
  })

  it('omits the rating parenthetical when a rating is missing', () => {
    render(
      <GameList
        games={[game({ white: { username: 'alice', result: 'win' } })]}
        username="alice"
        selectedIndex={null}
        onSelect={() => {}}
      />
    )

    expect(screen.getByText(/^alice vs/)).toBeTruthy()
  })
})
