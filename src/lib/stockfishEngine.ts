// src/lib/stockfishEngine.ts
import { Chess } from 'chess.js'
import type { EvalResult } from '../types'

export interface AnalysisProgress {
  completed: number
  total: number
}

/**
 * Converts a UCI move (e.g. "g1f3", or "e7e8q" for promotion) played from
 * `fen` into its SAN form (e.g. "Nf3", "e8=Q"). Task 4's `coachGame`
 * determines "best move" via exact SAN string equality against moves
 * produced by chess.js, so Stockfish's raw UCI bestmove must be converted
 * before it is returned from `evaluateFen`. Degrades gracefully: if the
 * FEN or UCI string is malformed/illegal, returns the raw UCI string
 * unchanged rather than throwing.
 */
export function uciToSan(fen: string, uciMove: string): string {
  if (!uciMove || uciMove.length < 4) return uciMove
  try {
    const chess = new Chess(fen)
    const move = chess.move({
      from: uciMove.slice(0, 2),
      to: uciMove.slice(2, 4),
      promotion: uciMove.length > 4 ? uciMove.slice(4) : undefined,
    })
    return move?.san ?? uciMove
  } catch {
    return uciMove
  }
}

/**
 * Pure parser for a batch of UCI engine output lines (as accumulated while
 * waiting for a `bestmove` response). Extracted out of `evaluateFen` so the
 * real production parsing logic is directly unit-testable without a worker.
 */
export function parseUciLines(lines: string[]): {
  evalCp: number
  bestMove: string
  mate?: number
  /** The multipv-2 line's cp score, if the engine reported one (see EvalResult.secondBestEvalCp). */
  secondEvalCp?: number
  /** Latest best line's moves (UCI), capped at PV_PLIES — see EvalResult.pv. */
  pv?: string[]
  /** Latest second-best line's moves (UCI), capped at PV_PLIES. */
  secondPv?: string[]
} {
  let evalCp = 0
  let mate: number | undefined
  let secondEvalCp: number | undefined
  let pv: string[] | undefined
  let secondPv: string[] | undefined
  for (const line of lines) {
    const pvMatch = line.match(/ pv (.+)$/)
    const pvMoves = pvMatch ? pvMatch[1].trim().split(/\s+/).slice(0, PV_PLIES) : undefined
    // `info` lines with no `multipv` field are the (single) best line, same
    // as multipv 1 — matches every pre-MultiPV line already handled here.
    const multipvMatch = line.match(/\bmultipv (\d+)/)
    const multipvIndex = multipvMatch ? Number(multipvMatch[1]) : 1
    const cpMatch = line.match(/score cp (-?\d+)/)
    const mateMatch = line.match(/score mate (-?\d+)/)
    if (multipvIndex === 1) {
      if (cpMatch) {
        evalCp = Number(cpMatch[1])
        // The last `info` line's score type wins: a cp score seen after an
        // earlier (shallower) mate score must clear that stale mate value,
        // mirroring how evalCp is simply overwritten.
        mate = undefined
      }
      if (mateMatch) mate = Number(mateMatch[1])
      if (pvMoves) pv = pvMoves
    } else if (multipvIndex === 2 && pvMoves) {
      secondPv = pvMoves
    }
    if (multipvIndex === 2 && cpMatch) {
      // Only cp scores are tracked for the second line, not mate scores —
      // a second line that's itself a forced mate is rare and left as
      // "no comparable-alternative data" rather than modeled precisely.
      secondEvalCp = Number(cpMatch[1])
    }
  }
  const bestLine = lines.find((l) => l.startsWith('bestmove'))
  const bestMove = bestLine?.split(' ')[1] ?? ''
  return { evalCp, bestMove, mate, secondEvalCp, pv, secondPv }
}

/** How much of each engine line to keep — enough for coachingEngine.ts's material checks. */
const PV_PLIES = 8

/**
 * Normalizes a raw UCI score to White's perspective.
 *
 * SUBTLE, EASY TO REGRESS: UCI `score cp` / `score mate` values are always
 * relative to the SIDE TO MOVE in the analyzed position, but `EvalResult`'s
 * documented contract (see src/types.ts, relied on throughout
 * coachingEngine.ts) is that `evalCp`/`mate` are always from WHITE's
 * perspective. Because the side to move alternates every ply, leaving the
 * raw values unflipped makes the sign oscillate ply-to-ply and corrupts
 * every centipawn-loss calculation. So: if the FEN's side-to-move field is
 * 'b', negate both scores.
 */
export function normalizeToWhitePerspective(
  fen: string,
  score: { evalCp: number; mate?: number }
): { evalCp: number; mate?: number } {
  const sideToMove = fen.split(/\s+/)[1]
  if (sideToMove !== 'b') return { evalCp: score.evalCp, mate: score.mate }
  return {
    evalCp: -score.evalCp,
    mate: score.mate === undefined ? undefined : -score.mate,
  }
}

/**
 * evalCp given to an already-checkmated position. Stockfish reports those as
 * "score mate 0", which has no sign (and 0 === -0), so on its own it can't
 * say who won; this decisive White-perspective score carries that instead.
 * `mate` stays 0 so consumers can still tell "checkmate on the board" apart
 * from "forced mate in N".
 */
export const CHECKMATE_CP = 100000

/** Default timeout (ms) for a `send()` call awaiting a matching response. */
const SEND_TIMEOUT_MS = 30000

/**
 * Wraps a single-threaded Stockfish WASM Web Worker behind a simple
 * promise-based API. Analyzes a game's FENs sequentially via an internal
 * queue and reports progress. If the worker fails to load, analyzeGame
 * rejects and callers (App.tsx) fall back to "engine analysis unavailable".
 */
export class StockfishEngine {
  private worker: Worker | null = null
  private progressCb: ((p: AnalysisProgress) => void) | null = null
  private loadFailed = false
  // Tracks the reject of whichever send() call is currently in flight, so a
  // worker-level error (which can happen at any time, not just mid-send) can
  // still surface as a rejection instead of leaving analyzeGame hanging.
  private pendingReject: ((err: Error) => void) | null = null
  // Stockfish only ever tracks one position/search at a time, so every
  // evaluateFen call — analyzeGame's own sequential batch as well as any
  // on-demand calls fired from outside it (variation moves played in quick
  // succession, best-move/hint) — runs through this queue rather than
  // talking to the worker directly. Without it, overlapping calls send
  // interleaved "position"/"go" commands to the single shared worker, and
  // since send()'s message listeners aren't correlated to a specific
  // request, whichever call's listener happens to see a response line
  // first claims it — corrupting or losing results for the others.
  //
  // A plain FIFO isn't enough on its own, though: background analyze-as-
  // you-go calls (one per move, queued automatically) can pile up several
  // real engine searches deep after a long, quickly-played line, and a
  // user clicking best-move/hint right after shouldn't have to wait behind
  // all of them. `evaluateFenPriority` inserts at the FRONT of the queue
  // instead — jumping ahead of anything not yet started, but never
  // touching whichever request is already mid-search (that's the same
  // interleaving corruption this queue exists to prevent).
  private queue: Array<() => Promise<void>> = []
  private processingQueue = false

  private runQueued<T>(task: () => Promise<T>, priority: boolean): Promise<T> {
    return new Promise((resolve, reject) => {
      // Runs the task and only settles once it's actually done, so
      // drainQueue's `await` below waits for one queued search to finish
      // before starting the next.
      const entry = () => task().then(resolve, reject)
      if (priority) this.queue.unshift(entry)
      else this.queue.push(entry)
      void this.drainQueue()
    })
  }

  private async drainQueue(): Promise<void> {
    if (this.processingQueue) return
    this.processingQueue = true
    while (this.queue.length > 0) {
      const next = this.queue.shift()!
      await next()
    }
    this.processingQueue = false
  }

  constructor() {
    try {
      // The worker is a plain static asset in public/engine/, NOT a module in
      // Vite's graph — routing it through Vite caused the raw .ts source to be
      // inlined as a data: URL in production builds (SyntaxError at load).
      const workerUrl = new URL('/engine/stockfish.worker.js', location.origin)
      // Tell the imported engine script (which reads its own worker's
      // location hash) where to fetch the matching .wasm file, since the
      // hash on this worker's own URL is the only override mechanism the
      // engine build exposes.
      workerUrl.hash = '/engine/stockfish-nnue-16-single.wasm'
      this.worker = new Worker(workerUrl)
      this.worker.onerror = () => {
        this.pendingReject?.(new Error('Stockfish worker error'))
        this.pendingReject = null
      }
      // MultiPV 2 so every search also reports the second-best line's eval —
      // coachingEngine.ts uses the gap between the top two lines to tell a
      // genuine sacrifice-among-good-options ('brilliant') apart from a
      // flashy-looking move that was actually forced (see
      // EvalResult.secondBestEvalCp). Set once, up front, rather than per
      // search — cheap engine-wide option, no need to repeat it.
      this.worker.postMessage('setoption name MultiPV value 2')
    } catch {
      this.loadFailed = true
    }
  }

  onProgress(cb: (p: AnalysisProgress) => void): void {
    this.progressCb = cb
  }

  /** Sends a UCI command and resolves with the response lines until `until` matches. */
  private send(command: string, until: (line: string) => boolean): Promise<string[]> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Stockfish worker unavailable'))
        return
      }
      // Captured so cleanup() always removes the listener from the worker it
      // was actually added to, even if terminate() nulls out this.worker
      // while this send() is still in flight (e.g. switching games mid-
      // analysis) before the pending message/timeout fires.
      const worker = this.worker
      const lines: string[] = []
      let timer: ReturnType<typeof setTimeout>
      const cleanup = () => {
        worker.removeEventListener('message', handleMessage)
        clearTimeout(timer)
        if (this.pendingReject === rejectAndCleanup) this.pendingReject = null
      }
      const handleMessage = (event: MessageEvent<string>) => {
        lines.push(event.data)
        if (until(event.data)) {
          cleanup()
          resolve(lines)
        }
      }
      const rejectAndCleanup = (err: Error) => {
        cleanup()
        reject(err)
      }
      timer = setTimeout(() => {
        rejectAndCleanup(new Error(`Stockfish command "${command}" timed out`))
      }, SEND_TIMEOUT_MS)
      this.pendingReject = rejectAndCleanup
      worker.addEventListener('message', handleMessage)
      worker.postMessage(command)
    })
  }

  /**
   * Evaluates a single position. Public so callers can analyze a
   * hypothetical/variation move on demand (see App.tsx's analyze-as-you-go
   * and best-move/hint handling), not just the sequential `analyzeGame`
   * batch below. Queued behind anything already queued (see `queue`'s
   * comment) so concurrent callers never talk to the worker at once.
   */
  evaluateFen(fen: string, depth: number): Promise<EvalResult> {
    return this.runQueued(() => this.runEvaluateFen(fen, depth), false)
  }

  /**
   * Same as `evaluateFen`, but jumps ahead of anything else queued (not yet
   * started) instead of joining the back of it. For best-move/hint: a user
   * clicking that button shouldn't have to wait behind a backlog of
   * automatic analyze-as-you-go calls built up from quickly exploring a
   * long line.
   */
  evaluateFenPriority(fen: string, depth: number): Promise<EvalResult> {
    return this.runQueued(() => this.runEvaluateFen(fen, depth), true)
  }

  private async runEvaluateFen(fen: string, depth: number): Promise<EvalResult> {
    // `position` has no engine response at all — fire-and-forget it rather
    // than awaiting a matching line that will never arrive.
    if (!this.worker) throw new Error('Stockfish worker unavailable')
    // Clear the engine's hash table first so every search starts fresh. It
    // otherwise carries over from earlier searches, so a position's eval
    // depended on what happened to be analyzed before it — one variation
    // explored mid-analysis changed nearly every later mainline eval and
    // flipped tags. ~30% slower per search; worth it for repeatable results.
    // Like `position`, no response to wait for.
    this.worker.postMessage('ucinewgame')
    this.worker.postMessage(`position fen ${fen}`)
    const lines = await this.send(`go depth ${depth}`, (line) => line.startsWith('bestmove'))

    const {
      evalCp: rawCp,
      bestMove: uciBestMove,
      mate: rawMate,
      secondEvalCp: rawSecondCp,
      pv,
      secondPv,
    } = parseUciLines(lines)
    const bestMove = uciBestMove ? uciToSan(fen, uciBestMove) : ''
    // UCI scores are side-to-move relative; EvalResult is White-relative.
    const normalized = normalizeToWhitePerspective(fen, { evalCp: rawCp, mate: rawMate })
    // Flipping a Black-to-move "mate 0" gives -0; store a plain 0.
    const mate = normalized.mate === 0 ? 0 : normalized.mate
    // Side to move is the one checkmated (see CHECKMATE_CP).
    const evalCp = rawMate === 0 ? (fen.split(/\s+/)[1] === 'b' ? CHECKMATE_CP : -CHECKMATE_CP) : normalized.evalCp
    const secondBestEvalCp =
      rawSecondCp !== undefined ? normalizeToWhitePerspective(fen, { evalCp: rawSecondCp }).evalCp : undefined

    return { evalCp, bestMove, mate, secondBestEvalCp, pv, secondPv }
  }

  /**
   * Analyzes each FEN in order, emitting progress after each ply. `onResult`
   * hands over each ply's eval the moment it's ready, so callers can show
   * the early moves while the rest of the game is still being analyzed.
   */
  async analyzeGame(
    fenAtPly: string[],
    depth: number,
    onResult?: (index: number, result: EvalResult) => void
  ): Promise<EvalResult[]> {
    if (this.loadFailed || !this.worker) {
      throw new Error('Stockfish engine unavailable')
    }

    const results: EvalResult[] = []
    for (let i = 0; i < fenAtPly.length; i++) {
      const result = await this.evaluateFen(fenAtPly[i], depth)
      results.push(result)
      onResult?.(i, result)
      this.progressCb?.({ completed: i + 1, total: fenAtPly.length })
    }
    return results
  }

  terminate(): void {
    this.worker?.terminate()
    this.worker = null
  }
}
