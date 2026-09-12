// src/components/GameList.tsx
import type { ChesscomGame } from '../types'
import { outcomeForPlayer } from '../lib/gameResult'

interface GameListProps {
  games: ChesscomGame[]
  username: string
  selectedIndex: number | null
  onSelect: (index: number) => void
}

const OUTCOME_LABEL: Record<string, string> = {
  win: 'Win',
  loss: 'Loss',
  draw: 'Draw',
}

export function GameList({ games, username, selectedIndex, onSelect }: GameListProps) {
  if (games.length === 0) {
    return <p className="empty-state">No recent games found.</p>
  }

  return (
    <ul className="game-list">
      {games.map((game, index) => {
        const date = new Date(game.end_time * 1000).toLocaleDateString()
        const outcome = outcomeForPlayer(game, username)
        return (
          <li key={game.url}>
            <button
              className={index === selectedIndex ? 'selected' : ''}
              onClick={() => onSelect(index)}
            >
              {outcome && <span className={`outcome-badge outcome-${outcome}`}>{OUTCOME_LABEL[outcome]}</span>}{' '}
              {game.white.username} vs {game.black.username} — {date} ({game.time_control})
            </button>
          </li>
        )
      })}
    </ul>
  )
}
