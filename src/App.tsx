// src/App.tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { parseGame } from './lib/gameParser'
import { coachGame } from './lib/coachingEngine'
import { StockfishEngine } from './lib/stockfishEngine'
import { isMobile, analysisDepthFor } from './lib/mobile'
import { isEditableTarget, nextNodeForKey } from './lib/moveNavigation'
import { describeTermination } from './lib/gameResult'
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
import { MoveList } from './components/MoveList'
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

  async function handleUsernameSubmit(name: string) {
    localStorage.setItem(USERNAME_STORAGE_KEY, name)
    setUsername(name)
    setFetchState('loading')
    setSelectedIndex(null)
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

      {tree && currentNodeId && (
        <>
          {selectedIndex !== null && (
            <p className="game-termination">{describeTermination(games[selectedIndex])}</p>
          )}
          <div className="game-view">
            <Board fen={currentFen} interactive onMoveAttempt={handleMoveAttempt} />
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
