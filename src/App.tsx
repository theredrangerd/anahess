// src/App.tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { parseGame } from './lib/gameParser'
import { coachGame } from './lib/coachingEngine'
import { StockfishEngine } from './lib/stockfishEngine'
import { isMobile, analysisDepthFor } from './lib/mobile'
import { isEditableTarget, nextNodeForKey } from './lib/moveNavigation'
import { describeTermination, outcomeForPlayer, playerColor, opponentUsername, OUTCOME_LABEL } from './lib/gameResult'
import {
  STARTING_FEN,
  addMove,
  attachCoaching,
  attachEval,
  createTreeFromMainline,
  getMainlinePath,
} from './lib/gameTree'
import { tryMove } from './lib/chessMove'
import { loadSavedGame, saveGame } from './lib/gamePersistence'
import { UsernameForm } from './components/UsernameForm'
import { GameList } from './components/GameList'
import { Board } from './components/Board'
import { EvalBar } from './components/EvalBar'
import { MoveList } from './components/MoveList'
import { MoveControls } from './components/MoveControls'
import { CoachingPanel } from './components/CoachingPanel'
import type { ChesscomGame, GameTree, GameSummary, AnalysisProgress } from './types'

const USERNAME_STORAGE_KEY = 'anahess.username'

type FetchState = 'idle' | 'loading' | 'error' | 'loaded'

export default function App() {
  const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_STORAGE_KEY) ?? '')
  const [fetchState, setFetchState] = useState<FetchState>('idle')
  const [games, setGames] = useState<ChesscomGame[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [tree, setTree] = useState<GameTree | null>(null)
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null)
  const [summary, setSummary] = useState<GameSummary | null>(null)
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null)
  const [engineUnavailable, setEngineUnavailable] = useState(false)
  const [parseError, setParseError] = useState(false)

  const treeRef = useRef<GameTree | null>(null)
  useEffect(() => {
    treeRef.current = tree
  }, [tree])

  useEffect(() => {
    navigator.storage?.persist?.().catch(() => {})
  }, [])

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

  async function handleUsernameSubmit(name: string) {
    localStorage.setItem(USERNAME_STORAGE_KEY, name)
    setUsername(name)
    setFetchState('loading')
    setSelectedIndex(null)
    // A fresh search invalidates any selectedIndex tied to the previous
    // games list, so drop it from history too rather than leaving a stale
    // Back target.
    window.history.replaceState({ selectedIndex: null }, '')
    setTree(null)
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
    let engine: StockfishEngine | null = null
    const game = games[selectedIndex]

    setTree(null)
    setCurrentNodeId(null)
    setSummary(null)
    setAnalysisProgress(null)
    setEngineUnavailable(false)
    setParseError(false)

    async function run() {
      const saved = await loadSavedGame(game.url)
      if (cancelled) return

      if (saved) {
        setTree(saved.tree)
        setCurrentNodeId(saved.tree.rootId)
        setSummary(saved.summary)
        return
      }

      const parsed = parseGame(game.pgn)
      if (!parsed) {
        setParseError(true)
        return
      }

      const initialTree = createTreeFromMainline(parsed.moves, parsed.fenAtPly)
      setTree(initialTree)
      setCurrentNodeId(initialTree.rootId)

      engine = new StockfishEngine()
      engine.onProgress((progress) => {
        if (cancelled) return
        setAnalysisProgress(progress)
      })
      const depth = analysisDepthFor(isMobile())

      try {
        const results = await engine.analyzeGame(parsed.fenAtPly, depth)
        if (cancelled) return
        const { coachedMoves, summary: s } = coachGame(parsed.moves, results)
        const mainline = getMainlinePath(initialTree)
        let analyzedTree = initialTree
        mainline.forEach((node, i) => {
          analyzedTree = attachEval(analyzedTree, node.id, results[i])
          analyzedTree = attachCoaching(analyzedTree, node.id, {
            tag: coachedMoves[i].tag,
            explanation: coachedMoves[i].explanation,
          })
        })
        setTree(analyzedTree)
        setSummary(s)
        void saveGame(game.url, { pgn: game.pgn, tree: analyzedTree, summary: s })
      } catch {
        if (!cancelled) setEngineUnavailable(true)
      } finally {
        engine?.terminate()
      }
    }

    run()

    return () => {
      cancelled = true
      engine?.terminate()
    }
  }, [selectedIndex, games])

  useEffect(() => {
    if (selectedIndex === null) return

    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return
      const currentTree = treeRef.current
      if (!currentTree) return
      setCurrentNodeId((prev) => {
        if (!prev) return prev
        const next = nextNodeForKey(event.key, currentTree, prev)
        if (next === null) return prev
        event.preventDefault()
        return next
      })
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedIndex])

  function handleMoveAttempt(from: string, to: string): boolean {
    if (!tree || !currentNodeId || selectedIndex === null) return false
    const currentFen = tree.nodes[currentNodeId].fen
    const attempt = tryMove(currentFen, from, to)
    if (!attempt) return false

    const { tree: nextTree, nodeId } = addMove(tree, currentNodeId, attempt.san, attempt.fen)
    setTree(nextTree)
    setCurrentNodeId(nodeId)
    void saveGame(games[selectedIndex].url, { pgn: games[selectedIndex].pgn, tree: nextTree, summary })
    return true
  }

  const currentFen = useMemo(() => {
    if (!tree || !currentNodeId) return STARTING_FEN
    return tree.nodes[currentNodeId].fen
  }, [tree, currentNodeId])

  const currentCoaching = tree && currentNodeId ? tree.nodes[currentNodeId].coached ?? null : null

  const selectedGame = selectedIndex !== null ? games[selectedIndex] : null
  const boardOrientation: 'white' | 'black' = selectedGame ? playerColor(selectedGame, username.trim()) : 'white'
  const selectedGameOutcome = selectedGame ? outcomeForPlayer(selectedGame, username.trim()) : null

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

        {tree && currentNodeId && (
          <>
            <div className="game-header">
              <span className="game-header-players">
                vs {opponentUsername(games[selectedIndex], username.trim())} (playing {boardOrientation})
              </span>
              <span className="game-header-date">
                {new Date(games[selectedIndex].end_time * 1000).toLocaleDateString()}
              </span>
              {selectedGameOutcome && (
                <span className={`outcome-badge outcome-${selectedGameOutcome}`}>
                  {OUTCOME_LABEL[selectedGameOutcome]}
                </span>
              )}
            </div>
            <p className="game-termination">{describeTermination(games[selectedIndex])}</p>
            <div className="game-view">
              <div className="board-column">
                <div className="board-with-eval">
                  <EvalBar evalResult={tree.nodes[currentNodeId].eval} fen={tree.nodes[currentNodeId].fen} />
                  <Board
                    fen={currentFen}
                    interactive
                    onMoveAttempt={handleMoveAttempt}
                    orientation={boardOrientation}
                  />
                </div>
                <MoveControls tree={tree} currentNodeId={currentNodeId} onSelectNode={setCurrentNodeId} />
              </div>
              <div className="side-panels">
                <MoveList tree={tree} currentNodeId={currentNodeId} onSelectNode={setCurrentNodeId} />
                <CoachingPanel
                  summary={summary}
                  currentMoveTag={currentCoaching}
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
        <GameList games={games} username={username} selectedIndex={selectedIndex} onSelect={selectGame} />
      )}
    </div>
  )
}
