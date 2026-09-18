// src/components/GameList.tsx
import { useMemo, useState } from 'react'
import type { ChesscomGame, GameSummary } from '../types'
import { outcomeForPlayer, OUTCOME_LABEL, formatGameDate } from '../lib/gameResult'
import { formatTimeControl } from '../lib/timeControl'
import { pgnMoveCount } from '../lib/gameParser'

interface GameListProps {
  games: ChesscomGame[]
  username: string
  selectedIndex: number | null
  onSelect: (index: number) => void
  summaries: Record<string, GameSummary | null>
  countryFlags: Record<string, string | null>
  favoriteIds: Set<string>
  onToggleFavorite: (gameId: string) => void
}

function ratingLabel(username: string, rating: number | undefined): string {
  return rating === undefined ? username : `${username} (${rating})`
}

function PlayerRow({
  username,
  rating,
  color,
  game,
  flag,
  accuracy,
}: {
  username: string
  rating: number | undefined
  color: 'white' | 'black'
  game: ChesscomGame
  flag: string | null
  accuracy: number | undefined
}) {
  const outcome = outcomeForPlayer(game, username)
  return (
    <div className="game-card-player">
      <span className={`player-color-swatch player-color-${color}`} aria-hidden="true" />
      {flag && <span>{flag}</span>}
      <span className="game-card-player-name">{ratingLabel(username, rating)}</span>
      {outcome && <span className={`outcome-badge outcome-${outcome}`}>{OUTCOME_LABEL[outcome]}</span>}
      <span
        className={`game-card-accuracy${accuracy !== undefined ? '' : ' game-card-accuracy-empty'}`}
        aria-label={accuracy !== undefined ? `Accuracy: ${accuracy}%` : 'Accuracy: not yet analyzed'}
      >
        {accuracy !== undefined ? `${accuracy}%` : '—'}
      </span>
    </div>
  )
}

// `username` (the searched player) and `selectedIndex` are part of the
// public props contract (App.tsx passes both, and a future pass may use
// `selectedIndex` to highlight the open game in the list) but aren't
// needed by this component's current rendering — each row shows its OWN
// seat's outcome via `outcomeForPlayer`, not one relative to the searched
// player. Left out of the destructure entirely (rather than destructured
// and unused) since `noUnusedLocals`/`noUnusedParameters` are on.
export function GameList({
  games,
  onSelect,
  summaries,
  countryFlags,
  favoriteIds,
  onToggleFavorite,
}: GameListProps) {
  const [favoritesOnly, setFavoritesOnly] = useState(false)

  // pgnMoveCount fully replays each game's PGN through chess.js's legality
  // machinery — not actually cheap — so it's computed once per `games`
  // change here rather than fresh on every render inside the list's .map().
  const moveCounts = useMemo(() => {
    const counts = new Map<string, number>()
    games.forEach((game) => counts.set(game.url, pgnMoveCount(game.pgn)))
    return counts
  }, [games])

  if (games.length === 0) {
    return <p className="empty-state">No recent games found.</p>
  }

  const visible = games
    .map((game, index) => ({ game, index }))
    .filter(({ game }) => !favoritesOnly || favoriteIds.has(game.url))

  return (
    <div>
      <label className="favorites-filter">
        <input
          type="checkbox"
          checked={favoritesOnly}
          onChange={(e) => setFavoritesOnly(e.target.checked)}
        />
        Favorites only
      </label>

      {visible.length === 0 ? (
        <p className="empty-state">No favorited games yet.</p>
      ) : (
        <ul className="game-list">
          {visible.map(({ game, index }) => {
            const tc = formatTimeControl(game.time_control)
            const summary = summaries[game.url] ?? null
            const favorited = favoriteIds.has(game.url)
            const moveCount = moveCounts.get(game.url) ?? 0

            return (
              <li key={game.url} className="game-card">
                <div className="game-card-timecontrol">
                  <span className="game-card-timecontrol-pill" title={tc.label}>
                    <span aria-hidden="true">{tc.icon}</span> {tc.shortLabel}
                  </span>
                </div>

                <div className="game-card-players">
                  <PlayerRow
                    username={game.white.username}
                    rating={game.white.rating}
                    color="white"
                    game={game}
                    flag={countryFlags[game.white.username.toLowerCase()] ?? null}
                    accuracy={summary?.accuracy.white}
                  />
                  <PlayerRow
                    username={game.black.username}
                    rating={game.black.rating}
                    color="black"
                    game={game}
                    flag={countryFlags[game.black.username.toLowerCase()] ?? null}
                    accuracy={summary?.accuracy.black}
                  />
                </div>

                <div className="game-card-moves">
                  <span className="game-card-moves-count">{moveCount}</span>
                  <span className="game-card-moves-label">moves</span>
                </div>
                <div className="game-card-date">{formatGameDate(game.end_time)}</div>

                <button className="game-card-review" onClick={() => onSelect(index)}>
                  Review
                </button>

                <button
                  className="game-card-favorite"
                  aria-label={favorited ? 'Remove favorite' : 'Add favorite'}
                  aria-pressed={favorited}
                  onClick={() => onToggleFavorite(game.url)}
                >
                  {favorited ? '♥' : '♡'}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
