// src/App.tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchRecentGames } from './lib/chesscomApi'
import { parseGame } from './lib/gameParser'
import { coachGame, coachMove, toMoveCoaching } from './lib/coachingEngine'
import { describeSavedGame } from './lib/gameStory'
import { StockfishEngine } from './lib/stockfishEngine'
import { isMobile, analysisDepthFor } from './lib/mobile'
import { isEditableTarget, nextNodeForKey, mistakeNodeIds, adjacentMistake, mistakePosition } from './lib/moveNavigation'
import { describeTermination, outcomeForPlayer, playerColor, opponentUsername, OUTCOME_LABEL } from './lib/gameResult'
import { checkmatedKingSquare } from './lib/evalBar'
import { soundAssetsForNode } from './lib/moveSound'
import { isSoundMuted, playSounds, setSoundMuted } from './lib/soundPlayer'
import {
  STARTING_FEN,
  addMove,
  attachCoaching,
  attachEval,
  createTreeFromMainline,
  destinationSquareForNode,
  getMainlinePath,
  getPath,
  referenceNodeForReveal,
} from './lib/gameTree'
import { tryMove, tryMoveSan } from './lib/chessMove'
import { loadSavedGame, saveGame, loadGameSummaries } from './lib/gamePersistence'
import { getCountryFlag } from './lib/countryLookup'
import { getFavoriteIds, setFavorite } from './lib/favorites'
import { parseDeepLinkParams, findGameById } from './lib/deepLink'
import { identifyOpening, isKnownOpeningLine } from './lib/openings'
import { UsernameForm } from './components/UsernameForm'
import { GameList } from './components/GameList'
import { Board } from './components/Board'
import { EvalBar } from './components/EvalBar'
import { MoveList } from './components/MoveList'
import { MoveControls } from './components/MoveControls'
import { CoachingPanel } from './components/CoachingPanel'
import { EvalGraph } from './components/EvalGraph'
import { IconBest, IconHint, IconMuted, IconSound } from './components/icons'
import type { ChesscomGame, GameTree, GameSummary, AnalysisProgress, MoveNode, EvalResult } from './types'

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
  const [highlightSquare, setHighlightSquare] = useState<string | null>(null)
  const [revealingBestMove, setRevealingBestMove] = useState(false)
  const [gameSummaries, setGameSummaries] = useState<Record<string, GameSummary | null>>({})
  const [countryFlags, setCountryFlags] = useState<Record<string, string | null>>({})
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set())
  const [deepLinkGameId, setDeepLinkGameId] = useState<string | null>(null)
  const [deepLinkNotFound, setDeepLinkNotFound] = useState(false)
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted())

  const treeRef = useRef<GameTree | null>(null)
  useEffect(() => {
    treeRef.current = tree
  }, [tree])

  // The keydown-driven arrow-key handler below is only re-created when
  // `selectedIndex` changes (see its effect's deps), so it can't just
  // close over `boardOrientation` from the current render — that'd freeze
  // it at whatever it was when the game was opened. A ref keeps it fresh
  // without re-subscribing the listener on every render.
  const boardOrientationRef = useRef<'white' | 'black'>('white')

  // Kept alive for the whole time a game is open (not just its initial
  // batch analysis) so variation moves can be analyzed as they're played
  // and the best-move/hint buttons can evaluate on demand. Terminated only
  // when switching games or unmounting (see the effect below).
  const engineRef = useRef<StockfishEngine | null>(null)

  // True while a game's batch analysis is still running. Saving a
  // half-analyzed game would make it load from the cache next time with no
  // summary and never resume analysis, so mid-analysis edits (variations,
  // best-move reveals) skip saving; the batch's own final save includes them.
  const analysisRunningRef = useRef(false)

  function persistGame(gameUrl: string, gamePgn: string, gameTree: GameTree, gameSummary: GameSummary | null) {
    if (analysisRunningRef.current) return
    void saveGame(gameUrl, { pgn: gamePgn, tree: gameTree, summary: gameSummary })
  }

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

  useEffect(() => {
    if (selectedIndex === null) return
    let cancelled = false
    const game = games[selectedIndex]

    setTree(null)
    setCurrentNodeId(null)
    setSummary(null)
    setAnalysisProgress(null)
    setEngineUnavailable(false)
    setParseError(false)
    setHighlightSquare(null)

    // Kept alive past this effect's own analysis (see engineRef's comment)
    // so on-demand evaluation of variation moves/best-move-hint keeps
    // working after the initial batch analysis finishes.
    const engine = new StockfishEngine()
    engineRef.current = engine

    async function run() {
      const saved = await loadSavedGame(game.url)
      if (cancelled) return

      if (saved) {
        setTree(saved.tree)
        setCurrentNodeId(saved.tree.rootId)
        // Games saved before the game story existed get one built from the
        // evals they already carry.
        const story = describeSavedGame(saved.tree, boardOrientationRef.current)
        const loaded = saved.summary && story ? { ...saved.summary, summaryText: story } : saved.summary
        setSummary(loaded)
        setGameSummaries((prev) => ({ ...prev, [game.url]: loaded }))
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

      engine.onProgress((progress) => {
        if (cancelled) return
        setAnalysisProgress(progress)
      })
      const depth = analysisDepthFor(isMobile())
      const mainline = getMainlinePath(initialTree)
      // Filled in as each ply finishes; coaching ply i needs ply i-1's eval
      // too, and the batch runs in order, so it's always there by then.
      const results: EvalResult[] = []
      analysisRunningRef.current = true

      try {
        // The batch below only covers the played moves (`fenAtPly` is
        // post-move positions), so the root — the starting position, before
        // White's first move — needs its own eval. Done first so the bar is
        // filled in from the moment the game opens.
        const rootEval = await engine.evaluateFen(STARTING_FEN, depth)
        if (cancelled) return
        setTree((prev) => (prev ? attachEval(prev, initialTree.rootId, rootEval) : prev))

        // Each ply's eval and coaching are attached the moment it's ready,
        // so the opening can be reviewed while the rest is still analyzing.
        // Functional updates throughout: the player may be adding variations
        // to the tree in the meantime, and those must survive.
        await engine.analyzeGame(parsed.fenAtPly, depth, (i, result) => {
          if (cancelled) return
          results[i] = result
          // The first move is judged against the starting position's eval.
          const prevEval = i === 0 ? rootEval : results[i - 1]
          const coached = coachMove(i, parsed.moves[i], prevEval, result, {
            before: parsed.fenAtPly[i - 1],
            after: parsed.fenAtPly[i],
            afterReply: parsed.fenAtPly[i + 1],
            inKnownOpening: isKnownOpeningLine(parsed.moves.slice(0, i + 1)),
          })
          const nodeId = mainline[i].id
          setTree((prev) => {
            if (!prev?.nodes[nodeId]) return prev
            const withEval = attachEval(prev, nodeId, result)
            return attachCoaching(withEval, nodeId, toMoveCoaching(coached))
          })
        })
        if (cancelled) return
        const { summary: s } = coachGame(parsed.moves, results, parsed.fenAtPly, rootEval, boardOrientationRef.current)
        analysisRunningRef.current = false
        setSummary(s)
        setGameSummaries((prev) => ({ ...prev, [game.url]: s }))
        // Saved only once complete (see analysisRunningRef), from the latest
        // tree so any variations played during analysis are kept.
        setTree((prev) => {
          if (prev) void saveGame(game.url, { pgn: game.pgn, tree: prev, summary: s })
          return prev
        })
      } catch {
        // No complete analysis is coming, so stop holding back saves —
        // variations played from here on should still persist.
        analysisRunningRef.current = false
        if (!cancelled) setEngineUnavailable(true)
      }
    }

    run()

    return () => {
      cancelled = true
      analysisRunningRef.current = false
      engine.terminate()
      if (engineRef.current === engine) engineRef.current = null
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
        setHighlightSquare(null)
        // nextNodeForKey deliberately returns the *same* id when there's
        // nowhere to go (e.g. ArrowRight at the end of a line) rather than
        // null, so a plain "assets exist" check would replay that node's
        // sound on every keypress even though nothing moved.
        if (next !== prev) {
          const assets = soundAssetsForNode(currentTree, next, boardOrientationRef.current)
          if (assets) playSounds(assets)
        }
        return next
      })
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedIndex])

  function toggleSoundMuted() {
    const next = !soundMuted
    setSoundMuted(next)
    setSoundMutedState(next)
  }

  // Wraps setCurrentNodeId for the move list / move controls, so jumping
  // to a different node always clears a stale best-move/hint highlight
  // left over from wherever the cursor was before, and plays that node's
  // move sound. Re-selecting the already-current node (e.g. clicking the
  // bolded move in the move list again) is a no-op, not a move, so it
  // must not replay the sound.
  function selectNode(nodeId: string) {
    setHighlightSquare(null)
    if (tree && nodeId !== currentNodeId) {
      const assets = soundAssetsForNode(tree, nodeId, boardOrientation)
      if (assets) playSounds(assets)
    }
    setCurrentNodeId(nodeId)
  }

  /**
   * Evaluates a just-played move (mainline replay or a brand-new
   * variation move) on demand and attaches eval + coaching to its node —
   * "analyze as you go" for lines that weren't covered by the initial
   * batch analysis. No-ops if the node's already analyzed (replaying an
   * existing child) or if the game's been switched away from mid-flight.
   *
   * Takes the node itself (read from the tree the caller already has in
   * hand right after addMove) rather than re-deriving it from `nodeId` via
   * treeRef: this function is invoked synchronously right after setTree,
   * in the same tick — treeRef.current only gets synced by an effect that
   * runs after React commits, so it's still the *previous* tree at that
   * point. For a brand-new node that's fine for an existing (replayed)
   * node, but a genuinely new one wouldn't exist in it yet, silently
   * skipping analysis for every new hypothetical move.
   */
  async function analyzeVariationMove(node: MoveNode, parentId: string, gameUrl: string, gamePgn: string) {
    const engine = engineRef.current
    if (!engine || node.eval) return

    const depth = analysisDepthFor(isMobile())
    // The parent already existed before this move was added, so the (possibly
    // one-render-stale) treeRef has it.
    const parent = treeRef.current?.nodes[parentId]
    let evalResult
    // The move is judged against its parent's eval. If the batch analysis
    // hasn't reached the parent yet (moves can be explored mid-analysis),
    // evaluate it here — otherwise there's nothing to compare against.
    // Searches are independent of each other (see runEvaluateFen), so this
    // gives exactly what the batch will later attach to the parent anyway.
    let fetchedParentEval: EvalResult | undefined
    try {
      if (parent && !parent.eval) fetchedParentEval = await engine.evaluateFen(parent.fen, depth)
      evalResult = await engine.evaluateFen(node.fen, depth)
    } catch {
      return
    }
    // engineRef.current changes identity only when switching games/unmounting
    // (see the loading effect above), so this doubles as "is this still the
    // same game we started analyzing for?"
    if (engineRef.current !== engine) return

    setTree((prev) => {
      if (!prev || !prev.nodes[node.id]) return prev
      // getPath includes the root, so the first move's path has length 2;
      // coachMove counts that first move as ply 0 (White).
      const ply = getPath(prev, node.id).length - 2
      const prevEval = prev.nodes[parentId]?.eval ?? fetchedParentEval
      const withEval = attachEval(prev, node.id, evalResult)
      const coached = coachMove(ply, node.san ?? '', prevEval, evalResult, {
        before: prev.nodes[parentId]?.fen,
        after: node.fen,
      })
      const withCoaching = attachCoaching(withEval, node.id, toMoveCoaching(coached))
      persistGame(gameUrl, gamePgn, withCoaching, summary)
      return withCoaching
    })
  }

  function handleMoveAttempt(from: string, to: string): boolean {
    if (!tree || !currentNodeId || selectedIndex === null) return false
    const currentFen = tree.nodes[currentNodeId].fen
    const attempt = tryMove(currentFen, from, to)
    if (!attempt) return false

    const { tree: nextTree, nodeId } = addMove(tree, currentNodeId, attempt.san, attempt.fen)
    setTree(nextTree)
    setCurrentNodeId(nodeId)
    setHighlightSquare(null)
    const assets = soundAssetsForNode(nextTree, nodeId, boardOrientation)
    if (assets) playSounds(assets)
    const gameUrl = games[selectedIndex].url
    const gamePgn = games[selectedIndex].pgn
    persistGame(gameUrl, gamePgn, nextTree, summary)
    void analyzeVariationMove(nextTree.nodes[nodeId], currentNodeId, gameUrl, gamePgn)
    return true
  }

  /**
   * Shared by the Best-move and Hint buttons: `referenceNode`'s best move,
   * SAN. Reads the already-computed `eval.bestMove` if available — every
   * analyzed node has one, mainline or variation — falling back to
   * evaluating on demand for a node the background analysis hasn't reached
   * yet. Uses `evaluateFenPriority` for that fallback rather than the
   * plain queued `evaluateFen`: a user clicking one of these buttons
   * shouldn't have to wait behind a backlog of automatic analyze-as-you-go
   * calls built up from quickly exploring a long line — see
   * stockfishEngine.ts's `evaluateFenPriority`.
   */
  async function getBestMoveSan(referenceNode: MoveNode): Promise<string | null> {
    if (referenceNode.eval?.bestMove) return referenceNode.eval.bestMove
    const engine = engineRef.current
    if (!engine) return null
    try {
      const depth = analysisDepthFor(isMobile())
      const result = await engine.evaluateFenPriority(referenceNode.fen, depth)
      if (engineRef.current !== engine) return null
      setTree((prev) => (prev?.nodes[referenceNode.id] ? attachEval(prev, referenceNode.id, result) : prev))
      return result.bestMove || null
    } catch {
      return null
    }
  }

  /**
   * Best-move (★) button: chess.com-style critique of the currently-viewed
   * move — reveals what should have been played INSTEAD of it (a sibling
   * variation branching from its parent), not a suggested reply to it. At
   * the very start of the game (no move to critique yet) this instead
   * shows the best move to play from there. Highlights the piece that
   * plays the revealed move.
   */
  async function revealBestMove() {
    if (!tree || !currentNodeId || selectedIndex === null || revealingBestMove) return
    const referenceNode = referenceNodeForReveal(tree, currentNodeId)
    const gameUrl = games[selectedIndex].url
    const gamePgn = games[selectedIndex].pgn

    setRevealingBestMove(true)
    try {
      const bestMove = await getBestMoveSan(referenceNode)
      if (!bestMove) return

      const attempt = tryMoveSan(referenceNode.fen, bestMove)
      if (!attempt) return

      const latestTree = treeRef.current ?? tree
      const { tree: nextTree, nodeId } = addMove(latestTree, referenceNode.id, attempt.san, attempt.fen)
      setTree(nextTree)
      setCurrentNodeId(nodeId)
      setHighlightSquare(attempt.from)
      const assets = soundAssetsForNode(nextTree, nodeId, boardOrientation)
      if (assets) playSounds(assets)
      persistGame(gameUrl, gamePgn, nextTree, summary)
      void analyzeVariationMove(nextTree.nodes[nodeId], referenceNode.id, gameUrl, gamePgn)
    } finally {
      setRevealingBestMove(false)
    }
  }

  /**
   * Hint (💡) button: same critique as Best-move (what should have been
   * played instead of the currently-viewed move), but doesn't play
   * anything — it navigates back to the position where that choice was
   * made (so the highlighted square lines up with what's on the board)
   * and only highlights the piece, leaving the destination for the player
   * to find themselves.
   */
  async function revealHint() {
    if (!tree || !currentNodeId || revealingBestMove) return
    const referenceNode = referenceNodeForReveal(tree, currentNodeId)

    setRevealingBestMove(true)
    try {
      const bestMove = await getBestMoveSan(referenceNode)
      if (!bestMove) return

      const attempt = tryMoveSan(referenceNode.fen, bestMove)
      if (!attempt) return

      if (referenceNode.id !== currentNodeId) {
        setCurrentNodeId(referenceNode.id)
        const assets = soundAssetsForNode(tree, referenceNode.id, boardOrientation)
        if (assets) playSounds(assets)
      }
      setHighlightSquare(attempt.from)
    } finally {
      setRevealingBestMove(false)
    }
  }

  const currentFen = useMemo(() => {
    if (!tree || !currentNodeId) return STARTING_FEN
    return tree.nodes[currentNodeId].fen
  }, [tree, currentNodeId])

  const currentCoaching = tree && currentNodeId ? tree.nodes[currentNodeId].coached ?? null : null
  // Highlights the mated king whenever the currently viewed position is
  // checkmate, mainline or variation alike — a stronger, unambiguous visual
  // cue that this specific ending was checkmate, rather than relying solely
  // on the termination text under the board.
  const checkmateSquare = useMemo(() => checkmatedKingSquare(currentFen), [currentFen])
  // Chess.com-style move-quality badge on the square the current move
  // landed on, mirroring the text explanation panel's own scope (current
  // move only, mainline or variation alike).
  const badgeSquare = useMemo(
    () => (tree && currentNodeId ? destinationSquareForNode(tree, currentNodeId) : undefined),
    [tree, currentNodeId]
  )

  // For a viewed mistake: an arrow for the move the engine wanted instead,
  // drawn from the position before the mistake (the parent's board).
  const betterMoveArrow = useMemo((): [string, string] | undefined => {
    if (!tree || !currentNodeId) return undefined
    const node = tree.nodes[currentNodeId]
    const parent = node.parentId ? tree.nodes[node.parentId] : undefined
    if (!node.coached?.bestMove || !parent) return undefined
    const attempt = tryMoveSan(parent.fen, node.coached.bestMove)
    return attempt ? [attempt.from, attempt.to] : undefined
  }, [tree, currentNodeId])

  // Opening name is a pure function of the mainline SAN sequence — no
  // engine needed, so it's available immediately, before/without analysis.
  const opening = useMemo(() => {
    if (!tree) return undefined
    const mainlineSan = getMainlinePath(tree)
      .map((node) => node.san)
      .filter((san): san is string => san !== null)
    return identifyOpening(mainlineSan)
  }, [tree])

  const selectedGame = selectedIndex !== null ? games[selectedIndex] : null
  const boardOrientation: 'white' | 'black' = selectedGame ? playerColor(selectedGame, username.trim()) : 'white'
  const selectedGameOutcome = selectedGame ? outcomeForPlayer(selectedGame, username.trim()) : null
  // The searched player's own inaccuracies/mistakes/blunders, in game order,
  // for the card's previous/next mistake buttons.
  const myMistakeIds = useMemo(
    () => (tree ? mistakeNodeIds(tree, boardOrientation) : []),
    [tree, boardOrientation]
  )
  const prevMistakeId = tree && currentNodeId ? adjacentMistake(tree, myMistakeIds, currentNodeId, -1) : null
  const nextMistakeId = tree && currentNodeId ? adjacentMistake(tree, myMistakeIds, currentNodeId, 1) : null


  useEffect(() => {
    boardOrientationRef.current = boardOrientation
  }, [boardOrientation])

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
            {opening && <p className="game-opening">{opening.name}</p>}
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
                    highlightSquare={highlightSquare ?? undefined}
                    checkmateSquare={checkmateSquare ?? undefined}
                    badgeSquare={badgeSquare}
                    badgeTag={currentCoaching?.tag}
                    arrow={betterMoveArrow}
                    threatSquare={currentCoaching?.threatSquare}
                  />
                </div>
                <div className="board-toolbar">
                  <MoveControls
                    tree={tree}
                    currentNodeId={currentNodeId}
                    onSelectNode={selectNode}
                    trailing={
                      <button
                        className="sound-toggle-button"
                        onClick={toggleSoundMuted}
                        aria-label={soundMuted ? 'Unmute move sounds' : 'Mute move sounds'}
                        aria-pressed={soundMuted}
                        title={soundMuted ? 'Sound off' : 'Sound on'}
                      >
                        {soundMuted ? <IconMuted /> : <IconSound />}
                      </button>
                    }
                  />
                  <div className="reveal-controls">
                    <button
                      className="reveal-button hint-button"
                      onClick={revealHint}
                      disabled={revealingBestMove}
                      aria-label="Hint"
                    >
                      <IconHint />
                      Hint
                    </button>
                    <button
                      className="reveal-button best-move-button"
                      onClick={revealBestMove}
                      disabled={revealingBestMove}
                      aria-label="Reveal best move"
                    >
                      <IconBest />
                      Best move
                    </button>
                  </div>
                </div>
              </div>
              <div className="side-panels">
                <MoveList tree={tree} currentNodeId={currentNodeId} onSelectNode={selectNode} />
                <CoachingPanel
                  summary={summary}
                  currentMoveTag={currentCoaching}
                  san={currentNodeId ? tree.nodes[currentNodeId].san : null}
                  ply={currentNodeId ? getPath(tree, currentNodeId).length - 2 : null}
                  mistakes={{
                    total: myMistakeIds.length,
                    position: currentNodeId ? mistakePosition(myMistakeIds, currentNodeId) : null,
                    onPrev: prevMistakeId ? () => selectNode(prevMistakeId) : undefined,
                    onNext: nextMistakeId ? () => selectNode(nextMistakeId) : undefined,
                  }}
                  viewerColor={boardOrientation}
                  renderGraph={(variant) => (
                    <EvalGraph
                      tree={tree}
                      currentNodeId={currentNodeId}
                      onSelectNode={selectNode}
                      playerColor={boardOrientation}
                      variant={variant}
                    />
                  )}
                  onPlayBest={revealBestMove}
                  playBestBusy={revealingBestMove}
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
  )
}
