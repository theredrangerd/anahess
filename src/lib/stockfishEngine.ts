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
 * Wraps a single-threaded Stockfish WASM Web Worker behind a simple
 * promise-based API. Analyzes a game's FENs sequentially via an internal
 * queue and reports progress. If the worker fails to load, analyzeGame
 * rejects and callers (App.tsx) fall back to "engine analysis unavailable".
 */
export class StockfishEngine {
  private worker: Worker | null = null
  private progressCb: ((p: AnalysisProgress) => void) | null = null
  private loadFailed = false

  constructor() {
    try {
      const workerUrl = new URL('../workers/stockfish.worker.ts', import.meta.url)
      // Tell the imported engine script (which reads its own worker's
      // location hash) where to fetch the matching .wasm file, since the
      // hash on this worker's own URL is the only override mechanism the
      // engine build exposes.
      workerUrl.hash = '/engine/stockfish-nnue-16-single.wasm'
      this.worker = new Worker(workerUrl)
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
      const handleMessage = (event: MessageEvent<string>) => {
        lines.push(event.data)
        if (until(event.data)) {
          this.worker!.removeEventListener('message', handleMessage)
          resolve(lines)
        }
      }
      this.worker.addEventListener('message', handleMessage)
      this.worker.onerror = () => {
        this.worker!.removeEventListener('message', handleMessage)
        reject(new Error('Stockfish worker error'))
      }
      this.worker.postMessage(command)
    })
  }

  private async evaluateFen(fen: string, depth: number): Promise<EvalResult> {
    await this.send(`position fen ${fen}`, () => true).catch(() => {
      /* position command has no response; ignore */
    })
    const lines = await this.send(`go depth ${depth}`, (line) => line.startsWith('bestmove'))

    let evalCp = 0
    let mate: number | undefined
    for (const line of lines) {
      const cpMatch = line.match(/score cp (-?\d+)/)
      const mateMatch = line.match(/score mate (-?\d+)/)
      if (cpMatch) evalCp = Number(cpMatch[1])
      if (mateMatch) mate = Number(mateMatch[1])
    }
    const bestLine = lines.find((l) => l.startsWith('bestmove'))
    const uciBestMove = bestLine?.split(' ')[1] ?? ''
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
