// src/App.tsx
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { loadGameSummaries } from './lib/gamePersistence'
import { getCountryFlag } from './lib/countryLookup'
import { getFavoriteIds, setFavorite } from './lib/favorites'
import { parseDeepLinkParams, findGameById } from './lib/deepLink'
import { UsernameForm } from './components/UsernameForm'
import { GameList } from './components/GameList'
import { GameView } from './components/GameView'
import type { ChesscomGame, GameSummary } from './types'

const USERNAME_STORAGE_KEY = 'anahess.username'

type FetchState = 'idle' | 'loading' | 'error' | 'loaded'

export default function App() {
  const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_STORAGE_KEY) ?? '')
  const [fetchState, setFetchState] = useState<FetchState>('idle')
  const [games, setGames] = useState<ChesscomGame[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [gameSummaries, setGameSummaries] = useState<Record<string, GameSummary | null>>({})
  const [countryFlags, setCountryFlags] = useState<Record<string, string | null>>({})
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set())
  const [deepLinkGameId, setDeepLinkGameId] = useState<string | null>(null)
  const [deepLinkNotFound, setDeepLinkNotFound] = useState(false)

  // Where the list was scrolled to when a game was opened, so Back lands on
  // the same card instead of the top of the page.
  const listScrollRef = useRef(0)

  useEffect(() => {
    navigator.storage?.persist?.().catch(() => {})
  }, [])

  // Handoff from the "Review on Anahess" Chrome extension: it opens this
  // app with ?chesscomUser=&gameId= in the URL. If present, skip the manual
  // search step and jump straight to that game — see deepLink.ts and
  // docs/superpowers/specs/2026-09-18-chesscom-review-extension-design.md.
  useEffect(() => {
    const params = parseDeepLinkParams(window.location.search)
    if (!params) return
    setDeepLinkGameId(params.gameId)
    void handleUsernameSubmit(params.chesscomUser)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!deepLinkGameId || fetchState !== 'loaded') return
    const index = games.findIndex((g) => g === findGameById(games, deepLinkGameId))
    if (index === -1) {
      setDeepLinkNotFound(true)
    } else {
      selectGame(index)
    }
    setDeepLinkGameId(null)
  }, [deepLinkGameId, fetchState, games])

  // Selecting a game pushes a history entry so the browser's own Back/Forward
  // buttons navigate between the game list and the game view, in addition to
  // the in-app Back button.
  function selectGame(index: number) {
    listScrollRef.current = window.scrollY
    window.history.pushState({ selectedIndex: index }, '')
    setSelectedIndex(index)
  }

  function goBackToList() {
    if (window.history.state?.selectedIndex !== undefined) {
      window.history.back()
    } else {
      setSelectedIndex(null)
    }
  }

  useEffect(() => {
    // Establish a base history entry with no game selected, so the very
    // first Back press from a game has somewhere defined to land.
    window.history.replaceState({ selectedIndex: null }, '')
    // Scroll is restored by hand below; the browser's own restoration would
    // fight it, since both views share one document.
    window.history.scrollRestoration = 'manual'

    function onPopState(event: PopStateEvent) {
      setSelectedIndex(event.state?.selectedIndex ?? null)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Before paint, so neither view flashes at the other's scroll position.
  useLayoutEffect(() => {
    window.scrollTo(0, selectedIndex === null ? listScrollRef.current : 0)
  }, [selectedIndex])

  async function handleUsernameSubmit(name: string) {
    localStorage.setItem(USERNAME_STORAGE_KEY, name)
    setUsername(name)
    setFetchState('loading')
    setSelectedIndex(null)
    // A fresh search invalidates any selectedIndex tied to the previous
    // games list, so drop it from history too rather than leaving a stale
    // Back target.
    window.history.replaceState({ selectedIndex: null }, '')
    setDeepLinkNotFound(false)
    try {
      const fetched = await fetchRecentGames(name)
      setGames(fetched)
      setFetchState('loaded')
    } catch {
      setFetchState('error')
    }
  }

  useEffect(() => {
    if (games.length === 0) return
    let cancelled = false

    void loadGameSummaries(games.map((g) => g.url)).then((result) => {
      if (!cancelled) setGameSummaries(result)
    })

    void getFavoriteIds().then((ids) => {
      if (!cancelled) setFavoriteIds(ids)
    })

    const usernames = new Set<string>()
    games.forEach((g) => {
      usernames.add(g.white.username.toLowerCase())
      usernames.add(g.black.username.toLowerCase())
    })
    usernames.forEach((u) => {
      void getCountryFlag(u).then((flag) => {
        if (!cancelled) setCountryFlags((prev) => ({ ...prev, [u]: flag }))
      })
    })

    return () => {
      cancelled = true
    }
  }, [games])

  async function toggleFavorite(gameId: string) {
    const next = !favoriteIds.has(gameId)

    // Optimistic: flip local state immediately, then persist. On failure,
    // revert so the UI doesn't lie about what's actually saved.
    setFavoriteIds((prev) => {
      const copy = new Set(prev)
      if (next) copy.add(gameId)
      else copy.delete(gameId)
      return copy
    })

    try {
      await setFavorite(gameId, next)
    } catch (error) {
      console.error('Failed to persist favorite toggle', error)
      setFavoriteIds((prev) => {
        const copy = new Set(prev)
        if (next) copy.delete(gameId)
        else copy.add(gameId)
        return copy
      })
    }
  }

  const handleSummary = useCallback((gameUrl: string, summary: GameSummary | null) => {
    setGameSummaries((prev) => ({ ...prev, [gameUrl]: summary }))
  }, [])

  const selectedGame = selectedIndex !== null ? games[selectedIndex] : null

  // The list stays mounted (just hidden) while a game is open, so coming back
  // is instant and keeps its filter and scroll position; the game view
  // mounts fresh per game.
  return (
    <div className="app">
      <div className="view" hidden={selectedGame !== null}>
        <h1>anahess</h1>
        <UsernameForm defaultUsername={username} onSubmit={handleUsernameSubmit} />

        {fetchState === 'loading' && <p>Loading recent games…</p>}
        {fetchState === 'error' && (
          <p className="error">
            Couldn't reach Chess.com.{' '}
            <button onClick={() => handleUsernameSubmit(username)}>Try again</button>
          </p>
        )}
        {deepLinkNotFound && (
          <p className="error">Couldn't find that game in your recent games — showing your full list instead.</p>
        )}

        {fetchState === 'loaded' && (
          <GameList
            games={games}
            username={username}
            selectedIndex={selectedIndex}
            onSelect={selectGame}
            summaries={gameSummaries}
            countryFlags={countryFlags}
            favoriteIds={favoriteIds}
            onToggleFavorite={toggleFavorite}
          />
        )}
      </div>

      {selectedGame && (
        <GameView
          key={selectedGame.url}
          game={selectedGame}
          username={username}
          onBack={goBackToList}
          onSummary={handleSummary}
        />
      )}
    </div>
  )
}
