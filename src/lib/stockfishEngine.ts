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
export function parseUciLines(lines: string[]): { evalCp: number; bestMove: string; mate?: number } {
  let evalCp = 0
  let mate: number | undefined
  for (const line of lines) {
    const cpMatch = line.match(/score cp (-?\d+)/)
    const mateMatch = line.match(/score mate (-?\d+)/)
    if (cpMatch) evalCp = Number(cpMatch[1])
    if (mateMatch) mate = Number(mateMatch[1])
  }
  const bestLine = lines.find((l) => l.startsWith('bestmove'))
  const bestMove = bestLine?.split(' ')[1] ?? ''
  return { evalCp, bestMove, mate }
}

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

  constructor() {
    try {
      const workerUrl = new URL('../workers/stockfish.worker.ts', import.meta.url)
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
      const lines: string[] = []
      let timer: ReturnType<typeof setTimeout>
      const cleanup = () => {
        this.worker!.removeEventListener('message', handleMessage)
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
      this.worker.addEventListener('message', handleMessage)
      this.worker.postMessage(command)
    })
  }

  private async evaluateFen(fen: string, depth: number): Promise<EvalResult> {
    // `position` has no engine response at all — fire-and-forget it rather
    // than awaiting a matching line that will never arrive.
    if (!this.worker) throw new Error('Stockfish worker unavailable')
    this.worker.postMessage(`position fen ${fen}`)
    const lines = await this.send(`go depth ${depth}`, (line) => line.startsWith('bestmove'))

    const { evalCp, bestMove: uciBestMove, mate } = parseUciLines(lines)
    const bestMove = uciBestMove ? uciToSan(fen, uciBestMove) : ''

    return { evalCp, bestMove, mate }
  }

  /** Analyzes each FEN in order, emitting progress after each ply. */
  async analyzeGame(fenAtPly: string[], depth: number): Promise<EvalResult[]> {
    if (this.loadFailed || !this.worker) {
      throw new Error('Stockfish engine unavailable')
    }

    const results: EvalResult[] = []
    for (let i = 0; i < fenAtPly.length; i++) {
      const result = await this.evaluateFen(fenAtPly[i], depth)
      results.push(result)
      this.progressCb?.({ completed: i + 1, total: fenAtPly.length })
    }
    return results
  }

  terminate(): void {
    this.worker?.terminate()
    this.worker = null
  }
}
