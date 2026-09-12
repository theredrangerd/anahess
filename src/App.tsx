// src/App.tsx
import { useEffect, useMemo, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { parseGame } from './lib/gameParser'
import { coachGame } from './lib/coachingEngine'
import { StockfishEngine } from './lib/stockfishEngine'
import { isMobile, analysisDepthFor } from './lib/mobile'
import { UsernameForm } from './components/UsernameForm'
import { GameList } from './components/GameList'
import { Board } from './components/Board'
import { MoveList } from './components/MoveList'
import { CoachingPanel } from './components/CoachingPanel'
import type {
  ChesscomGame,
  ParsedGame,
  CoachedMove,
  GameSummary,
  AnalysisProgress,
} from './types'

const USERNAME_STORAGE_KEY = 'anahess.username'

type FetchState = 'idle' | 'loading' | 'error' | 'loaded'

export default function App() {
  const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_STORAGE_KEY) ?? '')
  const [fetchState, setFetchState] = useState<FetchState>('idle')
  const [games, setGames] = useState<ChesscomGame[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)

  // Selecting a game pushes a history entry so the browser's own Back/Forward
  // buttons navigate between the game list and the game view, in addition to
  // the in-app Back button.
  function selectGame(index: number) {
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

    function onPopState(event: PopStateEvent) {
      setSelectedIndex(event.state?.selectedIndex ?? null)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const [parsedGame, setParsedGame] = useState<ParsedGame | null>(null)
  const [currentPly, setCurrentPly] = useState(0)
  const [coachedMoves, setCoachedMoves] = useState<CoachedMove[]>([])
  const [summary, setSummary] = useState<GameSummary | null>(null)
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null)
  const [engineUnavailable, setEngineUnavailable] = useState(false)
  const [parseError, setParseError] = useState(false)

  async function handleUsernameSubmit(name: string) {
    localStorage.setItem(USERNAME_STORAGE_KEY, name)
    setUsername(name)
    setFetchState('loading')
    setSelectedIndex(null)
    // A fresh search invalidates any selectedIndex tied to the previous
    // games list, so drop it from history too rather than leaving a stale
    // Back target.
    window.history.replaceState({ selectedIndex: null }, '')
    setParsedGame(null)
    setParseError(false)
    try {
      const fetched = await fetchRecentGames(name)
      setGames(fetched)
      setFetchState('loaded')
    } catch {
      setFetchState('error')
    }
  }

  useEffect(() => {
    if (selectedIndex === null) return
    let cancelled = false
    const game = games[selectedIndex]
    const parsed = parseGame(game.pgn)
    setParsedGame(parsed)
    setCurrentPly(0)
    setCoachedMoves([])
    setSummary(null)
    setAnalysisProgress(null)
    setEngineUnavailable(false)
    setParseError(!parsed)

    if (!parsed) return

    const engine = new StockfishEngine()
    engine.onProgress((progress) => {
      if (cancelled) return
      setAnalysisProgress(progress)
    })
    const depth = analysisDepthFor(isMobile())

    engine
      .analyzeGame(parsed.fenAtPly, depth)
      .then((results) => {
        if (cancelled) return
        const { coachedMoves: cm, summary: s } = coachGame(parsed.moves, results)
        setCoachedMoves(cm)
        setSummary(s)
      })
      .catch(() => {
        if (cancelled) return
        setEngineUnavailable(true)
      })
      .finally(() => engine.terminate())

    return () => {
      cancelled = true
      engine.terminate()
    }
  }, [selectedIndex, games])

  const currentFen = useMemo(() => {
    if (!parsedGame) return 'start'
    if (currentPly === 0) return 'start'
    return parsedGame.fenAtPly[currentPly - 1]
  }, [parsedGame, currentPly])

  const currentMoveTag = coachedMoves[currentPly - 1] ?? null

  const selectedGame = selectedIndex !== null ? games[selectedIndex] : null
  const boardOrientation: 'white' | 'black' =
    selectedGame?.black.username.toLowerCase() === username.trim().toLowerCase() ? 'black' : 'white'

  // Once a game is selected we're in the "game view" — the search form and
  // game list step aside so the selected game isn't buried below them, and
  // the only way back is the explicit Back control (or the browser's own
  // Back button, wired up via history above).
  if (selectedIndex !== null) {
    return (
      <div className="app">
        <button className="back-button" onClick={goBackToList}>
          ← Back to games
        </button>

        {parseError && (
          <p className="error">
            This game couldn't be loaded — it may have been aborted or is in an unsupported format.
          </p>
        )}

        {parsedGame && (
          <div className="game-view">
            <Board
              fen={currentFen === 'start' ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' : currentFen}
              orientation={boardOrientation}
            />
            <div className="side-panels">
              <MoveList
                moves={parsedGame.moves}
                coachedMoves={coachedMoves}
                currentPly={currentPly}
                onSelectPly={(ply) => setCurrentPly(ply + 1)}
              />
              <CoachingPanel
                summary={summary}
                currentMoveTag={currentMoveTag}
                analysisProgress={analysisProgress}
                engineUnavailable={engineUnavailable}
              />
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="app">
      <h1>anahess</h1>
      <UsernameForm defaultUsername={username} onSubmit={handleUsernameSubmit} />

      {fetchState === 'loading' && <p>Loading recent games…</p>}
      {fetchState === 'error' && (
        <p className="error">
          Couldn't reach Chess.com.{' '}
          <button onClick={() => handleUsernameSubmit(username)}>Try again</button>
        </p>
      )}
      {fetchState === 'loaded' && (
        <GameList games={games} selectedIndex={selectedIndex} onSelect={selectGame} />
      )}
    </div>
  )
}
