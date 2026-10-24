// src/components/GameView.tsx
// Everything about reviewing one game: the board, engine analysis,
// variations, coaching. Mounted keyed by the game's URL, so opening a
// different game always starts from fresh state and a fresh engine.
import { useEffect, useMemo, useRef, useState } from 'react'
import { parseGame } from '../lib/gameParser'
import { coachGame, coachMove, toMoveCoaching } from '../lib/coachingEngine'
import { describeSavedGame } from '../lib/gameStory'
import { StockfishEngine } from '../lib/stockfishEngine'
import { isMobile, analysisDepthFor, previewDepthFor } from '../lib/mobile'
import { isEditableTarget, nextNodeForKey, mistakeNodeIds, adjacentMistake, mistakePosition } from '../lib/moveNavigation'
import { describeTermination, outcomeForPlayer, playerColor, opponentUsername, OUTCOME_LABEL } from '../lib/gameResult'
import { checkmatedKingSquare } from '../lib/evalBar'
import { soundAssetsForNode } from '../lib/moveSound'
import { isSoundMuted, playSounds, setSoundMuted } from '../lib/soundPlayer'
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
} from '../lib/gameTree'
import { tryMove, tryMoveSan } from '../lib/chessMove'
import { loadSavedGame, saveGame } from '../lib/gamePersistence'
import { identifyOpening, isKnownOpeningLine } from '../lib/openings'
import { Board } from './Board'
import { EvalBar } from './EvalBar'
import { MoveList } from './MoveList'
import { MoveControls } from './MoveControls'
import { CoachingPanel } from './CoachingPanel'
import { EvalGraph } from './EvalGraph'
import { IconBest, IconHint, IconMuted, IconSound } from './icons'
import type { ChesscomGame, GameTree, GameSummary, AnalysisProgress, MoveNode, EvalResult } from '../types'

interface GameViewProps {
  game: ChesscomGame
  username: string
  onBack: () => void
  /** Reports the game's summary (loaded or freshly analyzed) so the list can show its accuracy. */
  onSummary: (gameUrl: string, summary: GameSummary | null) => void
}

export function GameView({ game, username, onBack, onSummary }: GameViewProps) {
  const [tree, setTree] = useState<GameTree | null>(null)
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null)
  const [summary, setSummary] = useState<GameSummary | null>(null)
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null)
  const [engineUnavailable, setEngineUnavailable] = useState(false)
  const [parseError, setParseError] = useState(false)
  const [highlightSquare, setHighlightSquare] = useState<string | null>(null)
  const [revealingBestMove, setRevealingBestMove] = useState(false)
  // The viewer's choice to open the full record while reviewing; any move
  // change closes it again (see the effect below).
  const [recordPinnedOpen, setRecordPinnedOpen] = useState(false)
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted())

  const boardOrientation: 'white' | 'black' = playerColor(game, username.trim())
  const outcome = outcomeForPlayer(game, username.trim())

  const treeRef = useRef<GameTree | null>(null)
  useEffect(() => {
    treeRef.current = tree
  }, [tree])

  // The keydown handler and the loading effect below are subscribed once per
  // mount, so they can't just close over `boardOrientation` from the current
  // render. A ref keeps it fresh without re-subscribing on every render.
  const boardOrientationRef = useRef(boardOrientation)

  // Kept alive for the whole time the game is open (not just its initial
  // batch analysis) so variation moves can be analyzed as they're played
  // and the best-move/hint buttons can evaluate on demand. Terminated on
  // unmount (see the effect below).
  const engineRef = useRef<StockfishEngine | null>(null)

  // True while a game's batch analysis is still running. Saving a
  // half-analyzed game would make it load from the cache next time with no
  // summary and never resume analysis, so mid-analysis edits (variations,
  // best-move reveals) skip saving; the batch's own final save includes them.
  const analysisRunningRef = useRef(false)

  // Mainline nodes whose eval so far only comes from the quick preview pass
  // (see the loading effect), not yet the full-depth one. Their best move
  // may not be the engine's real choice, so on-demand features that read a
  // node's eval (best-move/hint, judging a variation against its parent)
  // search such a node at full depth instead of trusting it.
  const preliminaryNodeIdsRef = useRef<Set<string>>(new Set())

  function persistGame(gameUrl: string, gamePgn: string, gameTree: GameTree, gameSummary: GameSummary | null) {
    if (analysisRunningRef.current) return
    void saveGame(gameUrl, { pgn: gamePgn, tree: gameTree, summary: gameSummary })
  }

  useEffect(() => {
    let cancelled = false

    // Kept alive past this effect's own analysis (see engineRef's comment)
    // so on-demand evaluation of variation moves/best-move-hint keeps
    // working after the initial batch analysis finishes.
    const engine = new StockfishEngine()
    engineRef.current = engine

    async function run() {
      // Storage can fail (e.g. an upgrade blocked by another tab — see db.ts);
      // that just means analyzing afresh.
      const saved = await loadSavedGame(game.url).catch(() => null)
      if (cancelled) return

      if (saved) {
        setTree(saved.tree)
        setCurrentNodeId(saved.tree.rootId)
        // Games saved before the game story existed get one built from the
        // evals they already carry.
        const story = describeSavedGame(saved.tree, boardOrientationRef.current)
        const loaded = saved.summary && story ? { ...saved.summary, summaryText: story } : saved.summary
        setSummary(loaded)
        onSummary(game.url, loaded)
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

      const mobile = isMobile()
      const depth = analysisDepthFor(mobile)
      const previewDepth = previewDepthFor(mobile)
      const mainline = getMainlinePath(initialTree)
      // The played moves (`fenAtPly` is post-move positions) plus the root —
      // the starting position, before White's first move — which the first
      // move is judged against. Searched as ply 0 of the same batch, so the
      // engine's in-order delivery hands it over before any move needs it.
      const { moves, fenAtPly } = parsed
      const positions = [STARTING_FEN, ...fenAtPly]
      analysisRunningRef.current = true

      // Which pass the progress line is describing; the engine counts the
      // root as one of its positions, the progress line counts moves only.
      let phase: 'preview' | 'deep' = 'preview'
      engine.onProgress(({ completed, total }) => {
        if (cancelled) return
        setAnalysisProgress({ completed: Math.max(0, completed - 1), total: total - 1, phase })
      })

      /**
       * One pass over the whole game at `passDepth`: each ply's eval and
       * coaching are attached the moment it's ready, so the game can be
       * reviewed while the rest is still analyzing. Functional updates
       * throughout: the player may be adding variations to the tree in the
       * meantime, and those must survive. Returns the root eval and every
       * ply's eval, for the game summary.
       */
      async function analyzePass(passDepth: number, preview: boolean) {
        // Filled in as each ply finishes; coaching ply i needs ply i-1's eval
        // too, and the engine delivers in order, so it's always there by then.
        const results: EvalResult[] = []
        let rootEval: EvalResult | undefined
        // Shown from the start of the pass, not just from its first finished
        // move: otherwise the line would vanish between the two passes (the
        // preview's last report reads "done").
        setAnalysisProgress({ completed: 0, total: moves.length, phase })
        await engine.analyzeGame(positions, passDepth, (index, result) => {
          if (cancelled) return
          if (index === 0) {
            rootEval = result
            if (preview) preliminaryNodeIdsRef.current.add(initialTree.rootId)
            else preliminaryNodeIdsRef.current.delete(initialTree.rootId)
            setTree((prev) => (prev ? attachEval(prev, initialTree.rootId, result) : prev))
            return
          }
          const i = index - 1
          results[i] = result
          // The first move is judged against the starting position's eval.
          const prevEval = i === 0 ? rootEval : results[i - 1]
          const coached = coachMove(i, moves[i], prevEval, result, {
            before: fenAtPly[i - 1],
            after: fenAtPly[i],
            afterReply: fenAtPly[i + 1],
            inKnownOpening: isKnownOpeningLine(moves.slice(0, i + 1)),
            // A shallow search is the likeliest to misjudge a sacrifice, and
            // a 'brilliant' that the deep pass then takes back is the most
            // jarring flip there is — so the preview never awards it. Every
            // other tag shows as-is; the deep pass re-coaches every move.
            allowBrilliant: !preview,
          })
          const nodeId = mainline[i].id
          if (preview) preliminaryNodeIdsRef.current.add(nodeId)
          else preliminaryNodeIdsRef.current.delete(nodeId)
          setTree((prev) => {
            if (!prev?.nodes[nodeId]) return prev
            const withEval = attachEval(prev, nodeId, result)
            return attachCoaching(withEval, nodeId, toMoveCoaching(coached))
          })
        })
        return { rootEval, results }
      }

      try {
        // Progressive depth: a quick shallow pass first, so every move has
        // an eval and a tag within seconds, then the full-depth pass
        // replaces them ply by ply. Skipped when it can't help: when the
        // preview isn't actually shallower, or when every position already
        // has a full-depth result cached (the deep pass is then instant).
        const fullyCached = await engine.isFullyCached(positions, depth)
        if (cancelled) return
        if (previewDepth < depth && !fullyCached) {
          await analyzePass(previewDepth, true)
          if (cancelled) return
        }
        phase = 'deep'
        const { rootEval, results } = await analyzePass(depth, false)
        if (cancelled) return
        // Summary and save only once the full-depth pass is done: the
        // preview's evals are provisional and mustn't be persisted (see
        // analysisRunningRef).
        const { summary: s } = coachGame(moves, results, fenAtPly, rootEval, boardOrientationRef.current)
        analysisRunningRef.current = false
        setSummary(s)
        onSummary(game.url, s)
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
        if (cancelled) return
        // If the full-depth pass failed partway, the moves it hadn't reached
        // still carry the quick preview's provisional eval and tag. Drop both
        // rather than leave them looking final: the tags could be wrong (the
        // preview exists to be corrected), and with saves no longer held
        // back, the next variation played would persist those shallow evals
        // into a saved game that never gets re-analyzed. Those moves end up
        // exactly like moves the engine never reached — no eval, no tag —
        // and Best move/Hint are disabled on them (see revealUnavailable).
        const provisional = [...preliminaryNodeIdsRef.current]
        preliminaryNodeIdsRef.current.clear()
        if (provisional.length > 0) {
          setTree((prev) => {
            if (!prev) return prev
            const nodes = { ...prev.nodes }
            for (const id of provisional) {
              if (nodes[id]) nodes[id] = { ...nodes[id], eval: undefined, coached: undefined }
            }
            return { ...prev, nodes }
          })
        }
        setEngineUnavailable(true)
      }
    }

    run()

    return () => {
      cancelled = true
      analysisRunningRef.current = false
      engine.terminate()
      if (engineRef.current === engine) engineRef.current = null
    }
    // onSummary is only called, never subscribed to, so a new callback
    // identity mustn't restart the analysis.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game])

  useEffect(() => {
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
  }, [])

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
    // Same when the parent only has the quick preview pass's eval: the move
    // is searched at full depth, so it's judged against a full-depth parent
    // (and once the deep pass has reached the parent, this is a cache hit).
    let fetchedParentEval: EvalResult | undefined
    try {
      if (parent && (!parent.eval || preliminaryNodeIdsRef.current.has(parent.id))) {
        fetchedParentEval = await engine.evaluateFen(parent.fen, depth)
      }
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
      const prevEval = fetchedParentEval ?? prev.nodes[parentId]?.eval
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
    if (!tree || !currentNodeId) return false
    const currentFen = tree.nodes[currentNodeId].fen
    const attempt = tryMove(currentFen, from, to)
    if (!attempt) return false

    const { tree: nextTree, nodeId } = addMove(tree, currentNodeId, attempt.san, attempt.fen)
    setTree(nextTree)
    setCurrentNodeId(nodeId)
    setHighlightSquare(null)
    const assets = soundAssetsForNode(nextTree, nodeId, boardOrientation)
    if (assets) playSounds(assets)
    persistGame(game.url, game.pgn, nextTree, summary)
    void analyzeVariationMove(nextTree.nodes[nodeId], currentNodeId, game.url, game.pgn)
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
   * stockfishEngine.ts's `evaluateFenPriority`. A node with only the quick
   * preview pass's eval counts as not reached yet: a shallow search's best
   * move isn't one to recommend.
   */
  async function getBestMoveSan(referenceNode: MoveNode): Promise<string | null> {
    const preliminary = preliminaryNodeIdsRef.current.has(referenceNode.id)
    if (referenceNode.eval?.bestMove && !preliminary) return referenceNode.eval.bestMove
    const engine = engineRef.current
    if (!engine) return null
    try {
      const depth = analysisDepthFor(isMobile())
      const result = await engine.evaluateFenPriority(referenceNode.fen, depth)
      if (engineRef.current !== engine) return null
      // A preliminary mainline node is left to the deep pass, which attaches
      // this same result (searches are repeatable) together with its coaching.
      if (!preliminary) {
        setTree((prev) => (prev?.nodes[referenceNode.id] ? attachEval(prev, referenceNode.id, result) : prev))
      }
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
    if (!tree || !currentNodeId || revealingBestMove) return
    const referenceNode = referenceNodeForReveal(tree, currentNodeId)
    const gameUrl = game.url
    const gamePgn = game.pgn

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
  // With the engine gone, Best move/Hint can only show a best move that's
  // already known; rather than a button that silently does nothing, disable
  // them where there's none.
  const revealUnavailable =
    engineUnavailable && !!tree && !!currentNodeId && !referenceNodeForReveal(tree, currentNodeId).eval?.bestMove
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

  // The searched player's own inaccuracies/mistakes/blunders, in game order,
  // for the card's previous/next mistake buttons.
  const myMistakeIds = useMemo(
    () => (tree ? mistakeNodeIds(tree, boardOrientation) : []),
    [tree, boardOrientation]
  )
  const prevMistakeId = tree && currentNodeId ? adjacentMistake(tree, myMistakeIds, currentNodeId, -1) : null
  const nextMistakeId = tree && currentNodeId ? adjacentMistake(tree, myMistakeIds, currentNodeId, 1) : null

  useEffect(() => {
    setRecordPinnedOpen(false)
  }, [currentNodeId])

  useEffect(() => {
    boardOrientationRef.current = boardOrientation
  }, [boardOrientation])

  // Two stages: at the starting position the game record has the side to
  // itself; once the viewer steps into the game it shrinks to a strip and the
  // feedback takes over. Opening it again (or returning to the start) restores it.
  const reviewing = !!tree && currentNodeId !== tree.rootId
  const recordExpanded = !reviewing || recordPinnedOpen
  const analyzing = analysisProgress !== null && analysisProgress.completed < analysisProgress.total
  const recordStatus = engineUnavailable
    ? 'Engine analysis unavailable — board replay still works.'
    : analyzing
      ? `${analysisProgress.phase === 'deep' ? 'Analyzing deeper: move ' : 'Analyzing move '}${analysisProgress.completed}/${analysisProgress.total}…`
      : summary?.summaryText ?? 'Step through the game to see feedback on each move.'

  // The header comes straight from the Chess.com game, so it renders at
  // once; only the board and panels wait for the tree to load.
  return (
    <div className="view">
      <button className="back-button" onClick={onBack}>
        ← Back to games
      </button>

      <div className="game-header">
        <span className="game-header-players">
          vs {opponentUsername(game, username.trim())} (playing {boardOrientation})
        </span>
        <span className="game-header-date">{new Date(game.end_time * 1000).toLocaleDateString()}</span>
        {outcome && <span className={`outcome-badge outcome-${outcome}`}>{OUTCOME_LABEL[outcome]}</span>}
      </div>
      {opening && <p className="game-opening">{opening.name}</p>}
      <p className="game-termination">{describeTermination(game)}</p>

      {parseError && (
        <p className="error">
          This game couldn't be loaded — it may have been aborted or is in an unsupported format.
        </p>
      )}

      {tree && currentNodeId && (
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
                  disabled={revealingBestMove || revealUnavailable}
                  title={revealUnavailable ? 'Engine analysis unavailable' : undefined}
                  aria-label="Hint"
                >
                  <IconHint />
                  Hint
                </button>
                <button
                  className="reveal-button best-move-button"
                  onClick={revealBestMove}
                  disabled={revealingBestMove || revealUnavailable}
                  title={revealUnavailable ? 'Engine analysis unavailable' : undefined}
                  aria-label="Reveal best move"
                >
                  <IconBest />
                  Best move
                </button>
              </div>
            </div>
          </div>
          <div className="side-panels" data-stage={reviewing ? 'review' : 'record'}>
            <section className="record" aria-label="Game record">
              <div className="record-header">
                {/* While reviewing, the feedback card carries the progress line itself. */}
                <p className="record-status" aria-live="polite">
                  {reviewing ? 'Game record' : recordStatus}
                </p>
                {reviewing && (
                  <button
                    type="button"
                    className="record-toggle"
                    aria-expanded={recordExpanded}
                    onClick={() => setRecordPinnedOpen((open) => !open)}
                  >
                    {recordExpanded ? 'Collapse' : 'All moves'}
                  </button>
                )}
              </div>
              <MoveList
                tree={tree}
                currentNodeId={currentNodeId}
                onSelectNode={selectNode}
                compact={!recordExpanded}
              />
            </section>
            <div className="coaching-slot" aria-hidden={!reviewing}>
              <div className="coaching-slot-inner">
            {reviewing && (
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
            )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
