// src/components/GameList.tsx
import type { ChesscomGame } from '../types'

interface GameListProps {
  games: ChesscomGame[]
  selectedIndex: number | null
  onSelect: (index: number) => void
}

export function GameList({ games, selectedIndex, onSelect }: GameListProps) {
  if (games.length === 0) {
    return <p className="empty-state">No recent games found.</p>
  }

  return (
    <ul className="game-list">
      {games.map((game, index) => {
        const date = new Date(game.end_time * 1000).toLocaleDateString()
        return (
          <li key={game.url}>
            <button
              className={index === selectedIndex ? 'selected' : ''}
              onClick={() => onSelect(index)}
            >
              {game.white.username} vs {game.black.username} — {date} ({game.time_control})
            </button>
          </li>
        )
      })}
    </ul>
  )
}
