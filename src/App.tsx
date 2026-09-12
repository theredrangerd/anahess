// src/App.tsx
import { useEffect, useMemo, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { parseGame } from './lib/gameParser'
import { coachGame } from './lib/coachingEngine'
import { StockfishEngine } from './lib/stockfishEngine'
import { isMobile, analysisDepthFor } from './lib/mobile'
import { isEditableTarget, nextPlyForKey } from './lib/moveNavigation'
import { describeTermination } from './lib/gameResult'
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

  useEffect(() => {
    if (!parsedGame) return

    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return
      setCurrentPly((prev) => {
        const next = nextPlyForKey(event.key, prev, parsedGame!.moves.length)
        if (next === null) return prev
        event.preventDefault()
        return next
      })
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [parsedGame])

  const currentFen = useMemo(() => {
    if (!parsedGame) return 'start'
    if (currentPly === 0) return 'start'
    return parsedGame.fenAtPly[currentPly - 1]
  }, [parsedGame, currentPly])

  const currentMoveTag = coachedMoves[currentPly - 1] ?? null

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
        <GameList games={games} username={username} selectedIndex={selectedIndex} onSelect={setSelectedIndex} />
      )}

      {parseError && (
        <p className="error">
          This game couldn't be loaded — it may have been aborted or is in an unsupported format.
        </p>
      )}

      {parsedGame && (
        <>
          {selectedIndex !== null && (
            <p className="game-termination">{describeTermination(games[selectedIndex])}</p>
          )}
          <div className="game-view">
            <Board fen={currentFen === 'start' ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' : currentFen} />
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
        </>
      )}
    </div>
  )
}
