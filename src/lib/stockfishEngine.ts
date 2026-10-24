// src/lib/stockfishEngine.ts
import { Chess } from 'chess.js'
import type { EvalResult } from '../types'
import { evalCache, withTimeout, CACHE_READ_TIMEOUT_MS, type EvalCache } from './evalCache'
import { enginePoolSizeFor, isMobile } from './mobile'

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

/** One engine worker in the pool, plus the bookkeeping that belongs to it alone. */
interface EngineSlot {
  worker: Worker
  /** True while a search runs on this worker — it's never handed a second one at once. */
  busy: boolean
  // Reject of this worker's in-flight send(), so a worker-level error (which
  // can happen at any time, not just mid-send) still surfaces as a rejection
  // instead of leaving its search hanging. Per worker, so one worker's error
  // rejects only its own search, never another worker's.
  pendingReject: ((err: Error) => void) | null
  /** Set once the worker is taken out of the pool (errored, timed out, or terminated). */
  retired: boolean
}

/**
 * The worker a search was given died (or was retired) before the search
 * could finish. Not the search's own fault, so it's retried on another
 * worker when there is one (see evaluate) rather than failed outright.
 */
class WorkerLostError extends Error {
  constructor() {
    super('Stockfish worker lost')
  }
}

interface QueuedJob {
  run: (slot: EngineSlot) => Promise<void>
  fail: (err: Error) => void
}

export interface StockfishEngineOptions {
  /** Workers to search on in parallel. Default: enginePoolSizeFor (see mobile.ts) for this device. */
  poolSize?: number
  /** Where finished searches are remembered (see evalCache.ts); null for none. Default: the app-wide evalCache. */
  cache?: EvalCache | null
}

function defaultPoolSize(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined
  return enginePoolSizeFor(isMobile(), cores)
}

/**
 * Wraps a small pool of single-threaded Stockfish WASM Web Workers behind a
 * simple promise-based API. Searches from every caller share one job queue,
 * and each idle worker takes the next job, so a game's analysis runs on
 * several cores at once. Finished searches are cached (see evalCache.ts).
 * If no worker can be loaded, analyzeGame rejects and callers (GameView)
 * fall back to "engine analysis unavailable".
 */
export class StockfishEngine {
  private slots: EngineSlot[] = []
  // How many workers the pool may grow to. Shrinks when a worker errors
  // (see spawnSlot) so a broken engine build isn't respawned over and over.
  private maxWorkers: number
  private cache: EvalCache | null
  private progressCb: ((p: AnalysisProgress) => void) | null = null
  private loadFailed = false
  private terminated = false
  // Stockfish only ever tracks one position/search at a time, so every
  // search — analyzeGame's batch as well as any on-demand calls fired from
  // outside it (variation moves played in quick succession, best-move/hint)
  // — runs through this queue, and a worker only ever gets its next job
  // once its current one is done. Without that, overlapping calls send
  // interleaved "position"/"go" commands to the same worker, and since a
  // worker's response lines carry no request id, whichever call's listener
  // happens to see a line first claims it — corrupting or losing results.
  //
  // A plain FIFO isn't enough on its own, though: background analyze-as-
  // you-go calls (one per move, queued automatically) can pile up several
  // real engine searches deep after a long, quickly-played line, and a
  // user clicking best-move/hint right after shouldn't have to wait behind
  // all of them. `evaluateFenPriority` inserts at the FRONT of the queue
  // instead — jumping ahead of anything not yet started, but never
  // touching a search already running on a worker (that's the same
  // interleaving corruption this queue exists to prevent).
  private queue: QueuedJob[] = []

  constructor(options: StockfishEngineOptions = {}) {
    this.maxWorkers = Math.max(1, Math.floor(options.poolSize ?? defaultPoolSize()))
    this.cache = options.cache === undefined ? evalCache : options.cache
    // Only the first worker starts up front; the rest spawn once there's
    // queued work for them (see dispatch), so opening an already-analyzed
    // saved game doesn't boot a whole pool of engines it never uses.
    if (!this.spawnSlot()) this.loadFailed = true
  }

  private spawnSlot(): EngineSlot | null {
    let worker: Worker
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
      worker = new Worker(workerUrl)
    } catch {
      // Can't make any more workers; settle for the ones already running.
      this.maxWorkers = this.slots.length
      return null
    }
    const slot: EngineSlot = { worker, busy: false, pendingReject: null, retired: false }
    worker.onerror = () => {
      if (slot.retired) return
      const reject = slot.pendingReject
      slot.pendingReject = null
      // A worker error (script/WASM failed to load, engine crashed) leaves
      // that worker unusable. Shrink the pool rather than spawn a
      // replacement, which would most likely fail the same way. Marking it
      // retired also covers a job that holds this worker but hasn't sent
      // its search yet (see runEvaluateFen): it fails at once instead of
      // posting to a dead worker and waiting out SEND_TIMEOUT_MS.
      this.maxWorkers = Math.max(0, this.maxWorkers - 1)
      this.retireSlot(slot)
      reject?.(new WorkerLostError())
    }
    // MultiPV 2 so every search also reports the second-best line's eval —
    // coachingEngine.ts uses the gap between the top two lines to tell a
    // genuine sacrifice-among-good-options ('brilliant') apart from a
    // flashy-looking move that was actually forced (see
    // EvalResult.secondBestEvalCp). Set once per worker, up front, rather
    // than per search — cheap engine-wide option, no need to repeat it.
    worker.postMessage('setoption name MultiPV value 2')
    this.slots.push(slot)
    return slot
  }

  /** Takes a worker out of the pool for good. */
  private retireSlot(slot: EngineSlot): void {
    const index = this.slots.indexOf(slot)
    if (index === -1) return
    this.slots.splice(index, 1)
    slot.retired = true
    slot.worker.terminate()
    if (this.slots.length === 0 && this.maxWorkers === 0) this.loadFailed = true
    // Spawns a replacement if the pool may still grow, or fails what's
    // queued if no worker is left to run it.
    this.dispatch()
  }

  /** Hands queued jobs to idle workers, growing the pool up to maxWorkers as needed. */
  private dispatch(): void {
    while (this.queue.length > 0) {
      let slot = this.slots.find((s) => !s.busy)
      if (!slot && !this.terminated && this.slots.length < this.maxWorkers) slot = this.spawnSlot() ?? undefined
      if (!slot) break
      const claimed = slot
      const job = this.queue.shift()!
      claimed.busy = true
      void job.run(claimed).finally(() => {
        claimed.busy = false
        this.dispatch()
      })
    }
    if (this.queue.length > 0 && this.slots.length === 0) {
      // Nothing will ever run these (terminated, or every worker failed).
      const err = new Error(this.terminated ? 'Stockfish engine terminated' : 'Stockfish worker unavailable')
      const stranded = this.queue
      this.queue = []
      stranded.forEach((job) => job.fail(err))
    }
  }

  onProgress(cb: (p: AnalysisProgress) => void): void {
    this.progressCb = cb
  }

  /** Sends a UCI command to one worker and resolves with its response lines until `until` matches. */
  private send(slot: EngineSlot, command: string, until: (line: string) => boolean): Promise<string[]> {
    return new Promise((resolve, reject) => {
      // The listener lives on this slot's own worker, so only that worker's
      // response lines ever reach it — other workers' searches can't be
      // mistaken for this one's.
      if (slot.retired) {
        reject(new WorkerLostError())
        return
      }
      const worker = slot.worker
      const lines: string[] = []
      let timer: ReturnType<typeof setTimeout>
      const cleanup = () => {
        worker.removeEventListener('message', handleMessage)
        clearTimeout(timer)
        if (slot.pendingReject === rejectAndCleanup) slot.pendingReject = null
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
        // The worker may still be mid-search, and its eventual `bestmove`
        // would be taken as the answer to whatever it runs next. Replace it
        // with a fresh one instead (retireSlot -> dispatch respawns).
        this.retireSlot(slot)
      }, SEND_TIMEOUT_MS)
      slot.pendingReject = rejectAndCleanup
      worker.addEventListener('message', handleMessage)
      worker.postMessage(command)
    })
  }

  /**
   * Evaluates a single position. Public so callers can analyze a
   * hypothetical/variation move on demand (see GameView's analyze-as-you-go
   * and best-move/hint handling), not just the `analyzeGame` batch below.
   * Answered from the cache when this position was already searched to
   * this depth; otherwise queued behind anything already queued (see
   * `queue`'s comment) so concurrent callers never share a worker at once.
   */
  evaluateFen(fen: string, depth: number): Promise<EvalResult> {
    return this.evaluate(fen, depth, false)
  }

  /**
   * Same as `evaluateFen`, but jumps ahead of anything else queued (not yet
   * started) instead of joining the back of it. For best-move/hint: a user
   * clicking that button shouldn't have to wait behind a backlog of
   * automatic analyze-as-you-go calls built up from quickly exploring a
   * long line, or behind the rest of a game's batch analysis.
   */
  evaluateFenPriority(fen: string, depth: number): Promise<EvalResult> {
    return this.evaluate(fen, depth, true)
  }

  /**
   * Queues the search synchronously, at call time — so back-to-back calls
   * keep their order and a priority call is at the front the moment it's
   * made — and looks the position up in the cache in parallel:
   *  - a hit that lands while the job is still queued answers it right
   *    there, without waiting behind the backlog or touching a worker;
   *  - a job that reaches a worker first waits for its lookup there before
   *    searching. Lookups are bounded (CACHE_READ_TIMEOUT_MS, then a miss),
   *    so a slow or hung cache can only ever delay a search, never stall it.
   */
  private evaluate(fen: string, depth: number, priority: boolean): Promise<EvalResult> {
    const cache = this.cache
    const lookup: Promise<EvalResult | undefined> = cache
      ? withTimeout(
          // An injected cache might throw synchronously instead of rejecting.
          Promise.resolve().then(() => cache.get(fen, depth)),
          CACHE_READ_TIMEOUT_MS
        )
      : Promise.resolve(undefined)

    return new Promise((resolve, reject) => {
      const job: QueuedJob = {
        // Only settles once the search is actually done, so the worker stays
        // marked busy (see dispatch) for the whole of it.
        run: async (slot) => {
          try {
            const hit = await lookup
            if (hit) {
              resolve(hit)
              return
            }
            const result = await this.runEvaluateFen(slot, fen, depth)
            cache?.set(fen, depth, result)
            resolve(result)
          } catch (err) {
            if (err instanceof WorkerLostError && !this.terminated) {
              // Its worker died under it: retry on another, ahead of anything
              // not yet started (it had already reached the front once). If
              // no worker is left, dispatch fails it instead.
              this.queue.unshift(job)
            } else {
              reject(err)
            }
          }
        },
        fail: reject,
      }
      if (priority) this.queue.unshift(job)
      else this.queue.push(job)
      this.dispatch()
      if (cache) {
        void lookup.then((hit) => {
          const index = this.queue.indexOf(job)
          if (!hit || index === -1) return
          this.queue.splice(index, 1)
          resolve(hit)
        })
      }
    })
  }

  /**
   * True when every position already has a cached result at `depth`, i.e.
   * analyzing them would need no engine search at all (see GameView, which
   * then skips its quick preview pass). Checks the last position first: in
   * a game not seen before, the opening is often cached from other games
   * but the final position almost never is, so a miss shows up at once.
   */
  async isFullyCached(fens: string[], depth: number): Promise<boolean> {
    const cache = this.cache
    if (!cache || fens.length === 0) return false
    // Bounded like every other lookup (see evaluate): a hung cache must not
    // keep GameView from starting its analysis.
    const lookup = (fen: string) =>
      withTimeout(
        Promise.resolve().then(() => cache.get(fen, depth)),
        CACHE_READ_TIMEOUT_MS
      )
    if (!(await lookup(fens[fens.length - 1]))) return false
    const hits = await Promise.all(fens.slice(0, -1).map(lookup))
    return hits.every((hit) => hit !== undefined)
  }

  private async runEvaluateFen(slot: EngineSlot, fen: string, depth: number): Promise<EvalResult> {
    // The worker can die while a job holding it waits on its cache lookup.
    if (slot.retired) throw new WorkerLostError()
    // Clear the engine's hash table first so every search starts fresh. It
    // otherwise carries over from earlier searches, so a position's eval
    // depended on what happened to be analyzed before it — one variation
    // explored mid-analysis changed nearly every later mainline eval and
    // flipped tags. ~30% slower per search; worth it for repeatable results,
    // and with a pool it's what keeps a result independent of which worker
    // ran it, and in what order — and so safe to cache.
    // `ucinewgame` and `position` have no engine response at all — fire-and-
    // forget them rather than awaiting a matching line that never arrives.
    slot.worker.postMessage('ucinewgame')
    slot.worker.postMessage(`position fen ${fen}`)
    const lines = await this.send(slot, `go depth ${depth}`, (line) => line.startsWith('bestmove'))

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
   * Analyzes every FEN, spread across the pool's workers. `onResult` hands
   * over each ply's eval as soon as it — and every ply before it — is
   * ready, so callers can show the early moves while the rest of the game
   * is still being analyzed.
   *
   * Plies are started in order, but on several workers they can finish out
   * of order; finished ones wait in `results` until the gap before them
   * fills, and are then delivered (and counted in progress) strictly in ply
   * order. Callers rely on that: coaching ply i needs ply i-1's eval.
   *
   * At most one ply per worker is queued at a time rather than the whole
   * game at once, so an on-demand evaluateFen (a variation move) waits
   * behind a few plies, not behind the rest of the game.
   */
  async analyzeGame(
    fenAtPly: string[],
    depth: number,
    onResult?: (index: number, result: EvalResult) => void
  ): Promise<EvalResult[]> {
    if (this.loadFailed || this.terminated || this.maxWorkers === 0) {
      throw new Error('Stockfish engine unavailable')
    }

    const total = fenAtPly.length
    const results: EvalResult[] = []
    const finished: boolean[] = Array.from({ length: total }, () => false)
    if (total === 0) return results

    return new Promise<EvalResult[]>((resolve, reject) => {
      let nextToStart = 0
      let delivered = 0
      let inFlight = 0
      let failed = false

      const fail = (err: unknown) => {
        if (failed) return
        failed = true
        reject(err)
      }

      const startMore = () => {
        while (!failed && nextToStart < total && inFlight < Math.max(1, this.maxWorkers)) {
          const i = nextToStart++
          inFlight++
          this.evaluateFen(fenAtPly[i], depth).then(
            (result) => {
              inFlight--
              if (failed) return
              results[i] = result
              finished[i] = true
              try {
                while (delivered < total && finished[delivered]) {
                  onResult?.(delivered, results[delivered])
                  delivered++
                  this.progressCb?.({ completed: delivered, total })
                }
              } catch (err) {
                fail(err)
                return
              }
              if (delivered === total) resolve(results)
              else startMore()
            },
            (err) => {
              inFlight--
              fail(err)
            }
          )
        }
      }
      startMore()
    })
  }

  /** Stops every worker. Searches still running or queued reject. */
  terminate(): void {
    this.terminated = true
    const slots = this.slots
    this.slots = []
    for (const slot of slots) {
      const reject = slot.pendingReject
      slot.pendingReject = null
      slot.retired = true
      slot.worker.terminate()
      reject?.(new Error('Stockfish engine terminated'))
    }
    this.dispatch()
  }
}
