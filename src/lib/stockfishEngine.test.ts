import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createEvalCache, CACHE_READ_TIMEOUT_MS } from './evalCache'
import { uciToSan, parseUciLines, normalizeToWhitePerspective, StockfishEngine, CHECKMATE_CP } from './stockfishEngine'

// Drains the microtask queue several times over — the queue/priority tests
// below trigger a chain of several .then() hops per step (message listener
// -> send()'s resolve -> runEvaluateFen's return -> the queue's own
// drain loop advancing to the next entry), more than a single
// `await Promise.resolve()` reliably flushes.
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve()
  }
}

// The single-worker, uncached engine most tests below exercise: one worker
// keeps command order fully predictable, and no cache keeps every call a
// real (fake) search, independent of what earlier tests evaluated. The pool
// and the cache get their own tests at the end.
const SERIAL = { poolSize: 1, cache: null }

describe('parseUciLines', () => {
  it('extracts centipawn eval and best move', () => {
    const result = parseUciLines(['info depth 12 score cp 35 pv e2e4', 'bestmove e2e4'])
    expect(result.evalCp).toBe(35)
    expect(result.bestMove).toBe('e2e4')
    expect(result.mate).toBeUndefined()
  })

  it('extracts a mate score', () => {
    const result = parseUciLines(['info depth 12 score mate 3 pv e2e4', 'bestmove e2e4'])
    expect(result.mate).toBe(3)
  })

  it('clears a stale mate score when a later info line reports a cp score', () => {
    // The engine can report a mate at a shallow depth and then walk it back at
    // a deeper iteration. The last score line must win for `mate` just as it
    // already does for `evalCp`.
    const result = parseUciLines([
      'info depth 6 score mate 3 pv e2e4',
      'info depth 18 score cp 42 pv e2e4',
      'bestmove e2e4',
    ])
    expect(result.mate).toBeUndefined()
    expect(result.evalCp).toBe(42)
  })

  it('keeps a mate score that appears after an earlier cp score', () => {
    const result = parseUciLines([
      'info depth 6 score cp 42 pv e2e4',
      'info depth 18 score mate 2 pv e2e4',
      'bestmove e2e4',
    ])
    expect(result.mate).toBe(2)
  })

  it('extracts the multipv-2 line\'s cp score separately from the best line', () => {
    const result = parseUciLines([
      'info depth 12 multipv 1 score cp 35 pv e2e4',
      'info depth 12 multipv 2 score cp 10 pv d2d4',
      'bestmove e2e4',
    ])
    expect(result.evalCp).toBe(35)
    expect(result.secondEvalCp).toBe(10)
  })

  it('keeps the deepest multipv-2 score as later, deeper info lines arrive', () => {
    const result = parseUciLines([
      'info depth 6 multipv 1 score cp 30 pv e2e4',
      'info depth 6 multipv 2 score cp 5 pv d2d4',
      'info depth 12 multipv 1 score cp 35 pv e2e4',
      'info depth 12 multipv 2 score cp 12 pv d2d4',
      'bestmove e2e4',
    ])
    expect(result.evalCp).toBe(35)
    expect(result.secondEvalCp).toBe(12)
  })

  it('leaves secondEvalCp undefined when no multipv-2 line is present', () => {
    const result = parseUciLines(['info depth 12 score cp 35 pv e2e4', 'bestmove e2e4'])
    expect(result.secondEvalCp).toBeUndefined()
  })

  it('leaves secondEvalCp undefined when the multipv-2 line only reports a mate score', () => {
    const result = parseUciLines([
      'info depth 12 multipv 1 score cp 35 pv e2e4',
      'info depth 12 multipv 2 score mate 4 pv d2d4',
      'bestmove e2e4',
    ])
    expect(result.secondEvalCp).toBeUndefined()
  })
})

describe('parseUciLines principal variations', () => {
  it("keeps the latest line's moves for both the best and second-best line, capped at 8 plies", () => {
    const result = parseUciLines([
      'info depth 10 multipv 1 score cp 20 pv e2e4 e7e5',
      'info depth 10 multipv 2 score cp 10 pv d2d4 d7d5',
      'info depth 16 multipv 1 score cp 30 pv e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3',
      'info depth 16 multipv 2 score cp 25 pv c2c4 e7e5',
      'bestmove e2e4',
    ])
    expect(result.pv).toEqual(['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6'])
    expect(result.secondPv).toEqual(['c2c4', 'e7e5'])
  })

  it('leaves them undefined when the engine reported no pv', () => {
    const result = parseUciLines(['info depth 0 score mate 0', 'bestmove (none)'])
    expect(result.pv).toBeUndefined()
    expect(result.secondPv).toBeUndefined()
  })
})

describe('normalizeToWhitePerspective', () => {
  const whiteToMoveFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const blackToMoveFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'

  it('leaves a White-to-move position unchanged', () => {
    expect(normalizeToWhitePerspective(whiteToMoveFen, { evalCp: 35 })).toEqual({
      evalCp: 35,
      mate: undefined,
    })
    expect(normalizeToWhitePerspective(whiteToMoveFen, { evalCp: -120, mate: -4 })).toEqual({
      evalCp: -120,
      mate: -4,
    })
  })

  it('negates the cp score for a Black-to-move position', () => {
    // Raw UCI +250 with Black to move means Black is winning -> -250 for White.
    expect(normalizeToWhitePerspective(blackToMoveFen, { evalCp: 250 })).toEqual({
      evalCp: -250,
      mate: undefined,
    })
    expect(normalizeToWhitePerspective(blackToMoveFen, { evalCp: -80 }).evalCp).toBe(80)
  })

  it('negates the mate score for a Black-to-move position', () => {
    // Raw "mate 3" with Black to move = Black mates in 3 = -3 for White.
    expect(normalizeToWhitePerspective(blackToMoveFen, { evalCp: 0, mate: 3 })).toEqual({
      evalCp: -0,
      mate: -3,
    })
    expect(normalizeToWhitePerspective(blackToMoveFen, { evalCp: 0, mate: -2 }).mate).toBe(2)
  })

  it('leaves an absent mate score absent', () => {
    expect(normalizeToWhitePerspective(blackToMoveFen, { evalCp: 10 }).mate).toBeUndefined()
  })
})

describe('uciToSan', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  it('converts a simple pawn push to SAN', () => {
    expect(uciToSan(startFen, 'e2e4')).toBe('e4')
  })

  it('converts a knight development move to SAN', () => {
    expect(uciToSan(startFen, 'g1f3')).toBe('Nf3')
  })

  it('converts a promotion move to SAN', () => {
    // White pawn on e7 ready to promote, both kings clear of e8.
    const promotionFen = '7k/4P3/8/8/8/8/8/4K3 w - - 0 1'
    expect(uciToSan(promotionFen, 'e7e8q')).toBe('e8=Q+')
  })

  it('falls back to the raw UCI string for an illegal move rather than throwing', () => {
    expect(uciToSan(startFen, 'e2e5')).toBe('e2e5')
  })

  it('falls back to the raw UCI string for a malformed/short move', () => {
    expect(uciToSan(startFen, '')).toBe('')
    expect(uciToSan(startFen, 'e2')).toBe('e2')
  })
})

describe('StockfishEngine cleanup race', () => {
  // Minimal Worker stand-in: records listeners, never responds, so the
  // in-flight send() is still pending when terminate() is called.
  class FakeWorker {
    private listeners: Record<string, Array<(e: MessageEvent) => void>> = {}
    onerror: (() => void) | null = null
    addEventListener(type: string, cb: (e: MessageEvent) => void): void {
      ;(this.listeners[type] ??= []).push(cb)
    }
    removeEventListener(type: string, cb: (e: MessageEvent) => void): void {
      this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l !== cb)
    }
    postMessage(): void {}
    terminate(): void {}
  }

  it('does not throw when terminate() races a pending send timing out', async () => {
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = FakeWorker
    vi.useFakeTimers()

    try {
      const engine = new StockfishEngine(SERIAL)
      const analysis = engine.analyzeGame(['startfen'], 10).catch(() => {})

      // Simulates switching away from the game mid-analysis: the worker is
      // torn down while a send() is still waiting on a response.
      engine.terminate()

      // Advancing past SEND_TIMEOUT_MS fires the pending send()'s timeout,
      // which used to dereference the now-null this.worker in cleanup().
      expect(() => vi.advanceTimersByTime(30_000)).not.toThrow()

      await analysis
    } finally {
      vi.useRealTimers()
      globalThis.Worker = originalWorker
    }
  })
})

describe('StockfishEngine.evaluateFen', () => {
  // Responds to any `go depth` command with a fixed line so evaluateFen (now
  // public, used for on-demand analysis of a single position outside the
  // sequential analyzeGame batch — see App.tsx) can be exercised end to end.
  class RespondingFakeWorker {
    private listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      if (!command.startsWith('go depth')) return
      const bestLine = { data: 'info depth 10 multipv 1 score cp 35 pv e2e4' } as MessageEvent
      const secondLine = { data: 'info depth 10 multipv 2 score cp 10 pv d2d4' } as MessageEvent
      const bestmoveEvent = { data: 'bestmove e2e4' } as MessageEvent
      queueMicrotask(() => {
        this.listeners.forEach((l) => l(bestLine))
        this.listeners.forEach((l) => l(secondLine))
        this.listeners.forEach((l) => l(bestmoveEvent))
      })
    }
    terminate(): void {}
  }

  it('evaluates a single position and returns a White-relative EvalResult, including the second-best line', async () => {
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = RespondingFakeWorker

    try {
      const engine = new StockfishEngine(SERIAL)
      const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      const result = await engine.evaluateFen(startFen, 10)

      expect(result.evalCp).toBe(35)
      expect(result.bestMove).toBe('e4')
      expect(result.secondBestEvalCp).toBe(10)
    } finally {
      globalThis.Worker = originalWorker
    }
  })

  it('flips secondBestEvalCp to White perspective for a Black-to-move position, same as evalCp', async () => {
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = RespondingFakeWorker

    try {
      const engine = new StockfishEngine(SERIAL)
      const blackToMoveFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
      const result = await engine.evaluateFen(blackToMoveFen, 10)

      // Raw UCI scores (35, 10) are Black-relative here, so White-relative flips both.
      expect(result.evalCp).toBe(-35)
      expect(result.secondBestEvalCp).toBe(-10)
    } finally {
      globalThis.Worker = originalWorker
    }
  })
})

describe('StockfishEngine.analyzeGame per-ply results', () => {
  // Answers each `go depth` with a score equal to how many searches it has
  // run so far, so the test can tell which ply's result is which.
  class CountingFakeWorker {
    private listeners: Array<(e: MessageEvent) => void> = []
    private searches = 0
    onerror: (() => void) | null = null
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      if (!command.startsWith('go depth')) return
      this.searches += 1
      const info = { data: `info depth 10 score cp ${this.searches} pv e2e4` } as MessageEvent
      const bestmove = { data: 'bestmove e2e4' } as MessageEvent
      queueMicrotask(() => {
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      })
    }
    terminate(): void {}
  }

  it('reports each ply to onResult as soon as it is analyzed, in order', async () => {
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = CountingFakeWorker

    try {
      const engine = new StockfishEngine(SERIAL)
      const whiteToMove = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      const seen: Array<[number, number]> = []
      const results = await engine.analyzeGame([whiteToMove, whiteToMove, whiteToMove], 10, (index, result) => {
        seen.push([index, result.evalCp])
      })

      expect(seen).toEqual([
        [0, 1],
        [1, 2],
        [2, 3],
      ])
      expect(results.map((r) => r.evalCp)).toEqual([1, 2, 3])
    } finally {
      globalThis.Worker = originalWorker
    }
  })
})

describe('StockfishEngine on an already-checkmated position', () => {
  // Stockfish's real output for a mated position: "score mate 0", no best move.
  class CheckmatedFakeWorker {
    private listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      if (!command.startsWith('go depth')) return
      const info = { data: 'info depth 0 score mate 0' } as MessageEvent
      const bestmove = { data: 'bestmove (none)' } as MessageEvent
      queueMicrotask(() => {
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      })
    }
    terminate(): void {}
  }

  it('resolves mate 0 into a decisive evalCp for whoever delivered the mate', async () => {
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = CheckmatedFakeWorker
    try {
      const engine = new StockfishEngine(SERIAL)
      // Black to move and mated (Scholar's mate) -> White won.
      const blackMated = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
      // White to move and mated (Fool's mate) -> Black won.
      const whiteMated = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
      expect(await engine.evaluateFen(blackMated, 10)).toMatchObject({ mate: 0, evalCp: CHECKMATE_CP })
      expect(await engine.evaluateFen(whiteMated, 10)).toMatchObject({ mate: 0, evalCp: -CHECKMATE_CP })
    } finally {
      globalThis.Worker = originalWorker
    }
  })
})

describe('StockfishEngine search independence', () => {
  // Records every command, answering each `go depth` straight away.
  class RecordingFakeWorker {
    static commands: string[] = []
    private listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      RecordingFakeWorker.commands.push(command)
      if (!command.startsWith('go depth')) return
      const info = { data: 'info depth 10 score cp 10 pv e2e4' } as MessageEvent
      const bestmove = { data: 'bestmove e2e4' } as MessageEvent
      queueMicrotask(() => {
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      })
    }
    terminate(): void {}
  }

  it('clears engine state before every search, so a result never depends on earlier searches', async () => {
    // Without this, the engine's hash table carries over between positions: analyzing one
    // extra position mid-game (a variation) changed 21 of 22 later evals and flipped tags.
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = RecordingFakeWorker
    RecordingFakeWorker.commands = []
    try {
      const engine = new StockfishEngine(SERIAL)
      const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      await engine.analyzeGame([fen, fen], 10)
      await engine.evaluateFen(fen, 10)

      const searchCommands = RecordingFakeWorker.commands.filter((c) => !c.startsWith('setoption'))
      expect(searchCommands).toEqual([
        'ucinewgame',
        `position fen ${fen}`,
        'go depth 10',
        'ucinewgame',
        `position fen ${fen}`,
        'go depth 10',
        'ucinewgame',
        `position fen ${fen}`,
        'go depth 10',
      ])
    } finally {
      globalThis.Worker = originalWorker
    }
  })
})

describe('StockfishEngine serializes overlapping evaluateFen calls', () => {
  // Records every `position`/`go` command sent, and holds each `go depth`
  // response back until the test explicitly releases it (resolveNext) —
  // lets the test observe exactly when the SECOND call's commands reach
  // the worker relative to the first call's response.
  class SequencedFakeWorker {
    // Stashed on construction so the test can reach the instance
    // StockfishEngine creates internally (`new Worker(...)`) without the
    // test having to subclass/spy on the constructor.
    static lastInstance: SequencedFakeWorker
    listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    sentCommands: string[] = []
    private pendingReleases: Array<() => void> = []
    constructor() {
      SequencedFakeWorker.lastInstance = this
    }
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      this.sentCommands.push(command)
      if (!command.startsWith('go depth')) return
      this.pendingReleases.push(() => {
        const bestmoveEvent = { data: 'bestmove e2e4' } as MessageEvent
        this.listeners.forEach((l) => l(bestmoveEvent))
      })
    }
    resolveNext(): void {
      this.pendingReleases.shift()?.()
    }
    terminate(): void {}
  }

  it('does not send the second position/go until the first search has responded', async () => {
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = SequencedFakeWorker

    try {
      const engine = new StockfishEngine(SERIAL)
      const worker = SequencedFakeWorker.lastInstance
      const fen1 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      const fen2 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

      // Fired concurrently, unawaited — exactly how App.tsx fires
      // analyzeVariationMove for several quickly-played hypothetical moves.
      const p1 = engine.evaluateFen(fen1, 10)
      const p2 = engine.evaluateFen(fen2, 10)

      await flushMicrotasks()
      // Only fen1's commands should have reached the worker so far — fen2's
      // must wait for fen1's search to finish, not interleave with it. The
      // leading setoption is sent once up front (see constructor), ahead of
      // any position/go.
      expect(worker.sentCommands).toEqual([
        'setoption name MultiPV value 2',
        'ucinewgame',
        `position fen ${fen1}`,
        'go depth 10',
      ])

      worker.resolveNext()
      await p1

      await flushMicrotasks()
      expect(worker.sentCommands).toEqual([
        'setoption name MultiPV value 2',
        'ucinewgame',
        `position fen ${fen1}`,
        'go depth 10',
        'ucinewgame',
        `position fen ${fen2}`,
        'go depth 10',
      ])

      worker.resolveNext()
      await p2
    } finally {
      globalThis.Worker = originalWorker
    }
  })

  it('evaluateFenPriority jumps ahead of calls still waiting in the queue', async () => {
    const originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = SequencedFakeWorker

    try {
      const engine = new StockfishEngine(SERIAL)
      const worker = SequencedFakeWorker.lastInstance
      const fenBackground1 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      const fenBackground2 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
      const fenUrgent = '8/8/8/8/8/8/8/K6k w - - 0 1'

      // Simulates a backlog of automatic analyze-as-you-go calls built up
      // from quickly exploring a long line: fenBackground1's search starts
      // immediately (nothing queued ahead of it yet), fenBackground2 is
      // still waiting behind it.
      engine.evaluateFen(fenBackground1, 10)
      const backgroundQueued = engine.evaluateFen(fenBackground2, 10)
      // A user clicking best-move/hint right after shouldn't wait behind
      // fenBackground2 — only behind whatever's already mid-search.
      const urgent = engine.evaluateFenPriority(fenUrgent, 10)

      await flushMicrotasks()
      expect(worker.sentCommands).toEqual([
        'setoption name MultiPV value 2',
        'ucinewgame',
        `position fen ${fenBackground1}`,
        'go depth 10',
      ])

      // fenBackground1 finishes -> the priority request should run NEXT,
      // ahead of fenBackground2 even though fenBackground2 was queued first.
      worker.resolveNext()
      await flushMicrotasks()
      expect(worker.sentCommands).toEqual([
        'setoption name MultiPV value 2',
        'ucinewgame',
        `position fen ${fenBackground1}`,
        'go depth 10',
        'ucinewgame',
        `position fen ${fenUrgent}`,
        'go depth 10',
      ])

      worker.resolveNext()
      await urgent
      await flushMicrotasks()
      expect(worker.sentCommands).toEqual([
        'setoption name MultiPV value 2',
        'ucinewgame',
        `position fen ${fenBackground1}`,
        'go depth 10',
        'ucinewgame',
        `position fen ${fenUrgent}`,
        'go depth 10',
        'ucinewgame',
        `position fen ${fenBackground2}`,
        'go depth 10',
      ])

      worker.resolveNext()
      await backgroundQueued
    } finally {
      globalThis.Worker = originalWorker
    }
  })
})

describe('StockfishEngine worker pool', () => {
  // Every instance is kept so the test can answer each worker separately,
  // in whatever order it likes — standing in for searches on several cores
  // finishing out of order.
  class PooledFakeWorker {
    static instances: PooledFakeWorker[] = []
    listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    sentCommands: string[] = []
    terminated = false
    private pending: Array<(cp: number) => void> = []
    constructor() {
      PooledFakeWorker.instances.push(this)
    }
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      this.sentCommands.push(command)
      if (!command.startsWith('go depth')) return
      this.pending.push((cp) => {
        const info = { data: `info depth 10 score cp ${cp} pv e2e4` } as MessageEvent
        const bestmove = { data: 'bestmove e2e4' } as MessageEvent
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      })
    }
    /** Answers this worker's oldest unanswered search with the given score. */
    answer(cp: number): void {
      this.pending.shift()?.(cp)
    }
    get searching(): boolean {
      return this.pending.length > 0
    }
    /** The FENs this worker was asked to search, in order. */
    get positions(): string[] {
      return this.sentCommands.filter((c) => c.startsWith('position fen ')).map((c) => c.slice('position fen '.length))
    }
    terminate(): void {
      this.terminated = true
    }
  }

  // Distinct White-to-move positions (8/8/... with the white king walking),
  // so each ply's FEN tells which ply a worker is searching.
  const fens = ['a1', 'b1', 'c1', 'd1', 'e1'].map((sq) => {
    const file = 'abcdefgh'.indexOf(sq[0])
    const rank = `${file > 0 ? file : ''}K${7 - file > 0 ? 7 - file : ''}`
    return `7k/8/8/8/8/8/8/${rank} w - - 0 1`
  })
  const workerSearching = (fen: string) => PooledFakeWorker.instances.find((w) => w.searching && w.positions.at(-1) === fen)!

  let originalWorker: typeof Worker
  beforeEach(() => {
    originalWorker = globalThis.Worker
    PooledFakeWorker.instances = []
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = PooledFakeWorker
  })
  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it('starts only one worker until there is work for more', () => {
    new StockfishEngine({ poolSize: 3, cache: null })
    expect(PooledFakeWorker.instances).toHaveLength(1)
  })

  it('runs plies on several workers at once, but delivers them strictly in ply order', async () => {
    const engine = new StockfishEngine({ poolSize: 3, cache: null })
    const seen: Array<[number, number]> = []
    const progress: number[] = []
    engine.onProgress((p) => progress.push(p.completed))
    const analysis = engine.analyzeGame(fens, 10, (i, r) => seen.push([i, r.evalCp]))

    await flushMicrotasks()
    // One ply per worker, started in order.
    expect(PooledFakeWorker.instances).toHaveLength(3)
    expect(PooledFakeWorker.instances.map((w) => w.positions)).toEqual([[fens[0]], [fens[1]], [fens[2]]])

    // Plies 2 and 1 finish before ply 0: nothing can be delivered yet.
    workerSearching(fens[2]).answer(102)
    workerSearching(fens[1]).answer(101)
    await flushMicrotasks()
    expect(seen).toEqual([])
    expect(progress).toEqual([])

    // Ply 0 lands -> 0, 1, 2 are delivered together, in order.
    workerSearching(fens[0]).answer(100)
    await flushMicrotasks()
    expect(seen).toEqual([
      [0, 100],
      [1, 101],
      [2, 102],
    ])

    workerSearching(fens[4]).answer(104)
    workerSearching(fens[3]).answer(103)
    const results = await analysis
    expect(seen.map(([i]) => i)).toEqual([0, 1, 2, 3, 4])
    expect(results.map((r) => r.evalCp)).toEqual([100, 101, 102, 103, 104])
    expect(progress).toEqual([1, 2, 3, 4, 5])
  })

  it('clears engine state before every search on every worker', async () => {
    const engine = new StockfishEngine({ poolSize: 2, cache: null })
    const analysis = engine.analyzeGame(fens.slice(0, 3), 10)
    for (let round = 0; round < 3; round++) {
      await flushMicrotasks()
      PooledFakeWorker.instances.forEach((w) => w.answer(0))
    }
    await analysis
    for (const worker of PooledFakeWorker.instances) {
      const commands = worker.sentCommands.filter((c) => !c.startsWith('setoption'))
      for (let i = 0; i < commands.length; i += 3) {
        expect(commands[i]).toBe('ucinewgame')
        expect(commands[i + 1]).toMatch(/^position fen /)
        expect(commands[i + 2]).toBe('go depth 10')
      }
    }
  })

  it('lets a priority search jump ahead of plies the batch has not started yet', async () => {
    const engine = new StockfishEngine({ poolSize: 2, cache: null })
    const urgentFen = '8/8/8/8/8/8/8/K6k w - - 0 1'
    const background = engine.evaluateFen(fens[3], 10)
    const analysis = engine.analyzeGame(fens.slice(0, 2), 10)
    await flushMicrotasks()
    const urgent = engine.evaluateFenPriority(urgentFen, 10)
    await flushMicrotasks()

    // Both workers are busy (fens[3], then ply 0); ply 1 and urgent wait —
    // urgent at the front. The first worker to free up takes urgent.
    workerSearching(fens[3]).answer(0)
    await background
    await flushMicrotasks()
    expect(workerSearching(urgentFen)).toBeTruthy()

    workerSearching(urgentFen).answer(5)
    expect((await urgent).evalCp).toBe(5)
    workerSearching(fens[0]).answer(0)
    await flushMicrotasks()
    workerSearching(fens[1]).answer(0)
    await analysis
  })

  it("retries a search whose worker errored on another worker, without disturbing that worker's own search", async () => {
    const engine = new StockfishEngine({ poolSize: 2, cache: null })
    const first = engine.evaluateFen(fens[0], 10)
    const second = engine.evaluateFen(fens[1], 10)
    await flushMicrotasks()

    workerSearching(fens[0]).onerror?.()
    await flushMicrotasks()
    // The surviving worker finishes its own search first, then takes the retry.
    const survivor = workerSearching(fens[1])
    survivor.answer(7)
    expect((await second).evalCp).toBe(7)
    await flushMicrotasks()
    expect(survivor.positions).toEqual([fens[1], fens[0]])
    survivor.answer(8)
    expect((await first).evalCp).toBe(8)
  })

  it('fails a search at once, not after the send timeout, when its only worker errors', async () => {
    vi.useFakeTimers()
    try {
      const engine = new StockfishEngine({ poolSize: 1, cache: null })
      const search = engine.evaluateFen(fens[0], 10)
      const settled = vi.fn()
      search.then(settled, settled)
      await flushMicrotasks()
      PooledFakeWorker.instances[0].onerror?.()
      await flushMicrotasks()
      expect(settled).toHaveBeenCalled()
      await expect(search).rejects.toThrow()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not send a search to a worker that errored while the job was waiting on its cache lookup', async () => {
    let finishLookup: (r: undefined) => void = () => {}
    const cache = {
      get: () => new Promise<undefined>((resolve) => (finishLookup = resolve)),
      set: () => {},
    }
    const engine = new StockfishEngine({ poolSize: 2, cache })
    const search = engine.evaluateFen(fens[0], 10)
    await flushMicrotasks()
    // The job holds the first worker, still waiting on its lookup.
    const first = PooledFakeWorker.instances[0]
    first.onerror?.()
    finishLookup(undefined)
    await flushMicrotasks()

    expect(first.sentCommands.filter((c) => c.startsWith('go'))).toEqual([])
    const retry = PooledFakeWorker.instances[1]
    expect(retry.positions).toEqual([fens[0]])
    retry.answer(4)
    expect((await search).evalCp).toBe(4)
  })

  it('terminate() stops every worker and rejects what is running or queued', async () => {
    const engine = new StockfishEngine({ poolSize: 2, cache: null })
    const running = engine.analyzeGame(fens, 10)
    const queued = engine.evaluateFen('8/8/8/8/8/8/8/K6k w - - 0 1', 10)
    await flushMicrotasks()

    engine.terminate()
    await expect(running).rejects.toThrow()
    await expect(queued).rejects.toThrow()
    expect(PooledFakeWorker.instances.every((w) => w.terminated)).toBe(true)
    await expect(engine.evaluateFen(fens[0], 10)).rejects.toThrow()
  })

  it('replaces a worker whose search timed out, so its late answer cannot reach the next search', async () => {
    vi.useFakeTimers()
    try {
      const engine = new StockfishEngine({ poolSize: 1, cache: null })
      const stuck = engine.evaluateFen(fens[0], 10)
      const next = engine.evaluateFen(fens[1], 10)
      await flushMicrotasks()
      const stuckWorker = PooledFakeWorker.instances[0]

      vi.advanceTimersByTime(30_000)
      await expect(stuck).rejects.toThrow(/timed out/)
      await flushMicrotasks()
      expect(stuckWorker.terminated).toBe(true)

      const fresh = PooledFakeWorker.instances[1]
      expect(fresh.positions).toEqual([fens[1]])
      fresh.answer(3)
      expect((await next).evalCp).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('StockfishEngine eval cache', () => {
  class CountingWorker {
    static searches = 0
    private listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      if (!command.startsWith('go depth')) return
      CountingWorker.searches += 1
      const info = { data: `info depth 10 score cp ${CountingWorker.searches} pv e2e4` } as MessageEvent
      const bestmove = { data: 'bestmove e2e4' } as MessageEvent
      queueMicrotask(() => {
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      })
    }
    terminate(): void {}
  }

  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  let originalWorker: typeof Worker
  beforeEach(() => {
    originalWorker = globalThis.Worker
    CountingWorker.searches = 0
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = CountingWorker
  })
  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it('answers a repeat of an already-searched position without a worker search', async () => {
    const engine = new StockfishEngine({ poolSize: 1, cache: createEvalCache(null) })
    const first = await engine.evaluateFen(fen, 10)
    const again = await engine.evaluateFen(fen, 10)
    const results = await engine.analyzeGame([fen], 10)

    expect(CountingWorker.searches).toBe(1)
    expect(again).toEqual(first)
    expect(results[0]).toEqual(first)
  })

  it('still searches the same position at a different depth', async () => {
    const engine = new StockfishEngine({ poolSize: 1, cache: createEvalCache(null) })
    await engine.evaluateFen(fen, 10)
    await engine.evaluateFen(fen, 16)
    expect(CountingWorker.searches).toBe(2)
  })

  it('isFullyCached reports whether every position already has a result at that depth', async () => {
    const cache = createEvalCache(null)
    const engine = new StockfishEngine({ poolSize: 1, cache })
    const other = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    await engine.evaluateFen(fen, 16)
    expect(await engine.isFullyCached([fen, other], 16)).toBe(false)
    await engine.evaluateFen(other, 16)
    expect(await engine.isFullyCached([fen, other], 16)).toBe(true)
    expect(await engine.isFullyCached([fen, other], 10)).toBe(false)
  })
})

describe('StockfishEngine with a slow or hung cache', () => {
  class ManualWorker {
    static instances: ManualWorker[] = []
    listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    goCommands: string[] = []
    private lastFen = ''
    constructor() {
      ManualWorker.instances.push(this)
    }
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      if (command.startsWith('position fen ')) this.lastFen = command.slice('position fen '.length)
      if (!command.startsWith('go depth')) return
      this.goCommands.push(this.lastFen)
    }
    answer(): void {
      const bestmove = { data: 'bestmove e2e4' } as MessageEvent
      this.listeners.forEach((l) => l(bestmove))
    }
    terminate(): void {}
  }

  const a = '8/8/8/8/8/8/8/K6k w - - 0 1'
  const b = '8/8/8/8/8/8/8/1K5k w - - 0 1'
  const c = '8/8/8/8/8/8/8/2K4k w - - 0 1'

  /** A cache whose every lookup stays pending until the test resolves it (as a miss). */
  function manualCache() {
    const pending = new Map<string, () => void>()
    return {
      pending,
      get: (fen: string) => new Promise<undefined>((resolve) => pending.set(fen, () => resolve(undefined))),
      set: () => {},
    }
  }

  let originalWorker: typeof Worker
  beforeEach(() => {
    originalWorker = globalThis.Worker
    ManualWorker.instances = []
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = ManualWorker
  })
  afterEach(() => {
    vi.useRealTimers()
    globalThis.Worker = originalWorker
  })

  it('treats a lookup that never finishes as a miss, so evaluateFen, analyzeGame and isFullyCached still complete', async () => {
    vi.useFakeTimers()
    const hung = { get: () => new Promise<undefined>(() => {}), set: () => {} }
    const engine = new StockfishEngine({ poolSize: 1, cache: hung })
    const worker = ManualWorker.instances[0]

    const cached = engine.isFullyCached([a, b], 16)
    await vi.advanceTimersByTimeAsync(CACHE_READ_TIMEOUT_MS)
    expect(await cached).toBe(false)

    const single = engine.evaluateFen(a, 16)
    await vi.advanceTimersByTimeAsync(CACHE_READ_TIMEOUT_MS)
    expect(worker.goCommands).toEqual([a])
    worker.answer()
    await single

    const analysis = engine.analyzeGame([b], 16)
    await vi.advanceTimersByTimeAsync(CACHE_READ_TIMEOUT_MS)
    worker.answer()
    expect(await analysis).toHaveLength(1)
  })

  it('puts a priority call at the front the moment it is made, however slow its lookup', async () => {
    const cache = manualCache()
    const engine = new StockfishEngine({ poolSize: 1, cache })
    const worker = ManualWorker.instances[0]
    const running = engine.evaluateFen(a, 16)
    const backlog = engine.evaluateFen(b, 16)
    await flushMicrotasks()
    cache.pending.get(a)!()
    await flushMicrotasks()
    expect(worker.goCommands).toEqual([a])

    // c's lookup is still pending, b's already done — c is still next.
    const urgent = engine.evaluateFenPriority(c, 16)
    await flushMicrotasks()
    cache.pending.get(b)!()
    worker.answer()
    await running
    await flushMicrotasks()
    cache.pending.get(c)!()
    await flushMicrotasks()
    expect(worker.goCommands).toEqual([a, c])

    worker.answer()
    await urgent
    await flushMicrotasks()
    expect(worker.goCommands).toEqual([a, c, b])
    worker.answer()
    await backlog
  })

  it('keeps call order for back-to-back calls even when their lookups finish out of order', async () => {
    const cache = manualCache()
    const engine = new StockfishEngine({ poolSize: 1, cache })
    const worker = ManualWorker.instances[0]
    const first = engine.evaluateFen(a, 16)
    const second = engine.evaluateFen(b, 16)
    await flushMicrotasks()
    cache.pending.get(b)!()
    await flushMicrotasks()
    expect(worker.goCommands).toEqual([])
    cache.pending.get(a)!()
    await flushMicrotasks()
    expect(worker.goCommands).toEqual([a])
    worker.answer()
    await first
    await flushMicrotasks()
    expect(worker.goCommands).toEqual([a, b])
    worker.answer()
    await second
  })

  it('answers a cache hit straight away, without waiting behind queued searches', async () => {
    const hitResult = { evalCp: 42, bestMove: 'Kb2' }
    const cache = {
      get: async (fen: string) => (fen === c ? hitResult : undefined),
      set: () => {},
    }
    const engine = new StockfishEngine({ poolSize: 1, cache })
    const worker = ManualWorker.instances[0]
    void engine.evaluateFen(a, 16)
    void engine.evaluateFen(b, 16)
    expect(await engine.evaluateFen(c, 16)).toEqual(hitResult)
    expect(worker.goCommands).toEqual([a])
  })
})
