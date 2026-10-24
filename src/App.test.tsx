import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Chess } from 'chess.js'
import App from './App'
import { fetchRecentGames } from './lib/chesscomApi'
import { STARTING_FEN } from './lib/gameTree'
import type { ChesscomGame } from './types'

vi.mock('./lib/chesscomApi', () => ({ fetchRecentGames: vi.fn() }))

// Every test here opens the same few positions (1. e4 e5) against a fake
// engine that answers them differently, so a shared eval cache would serve
// one test's fake results to the next. The cache has its own tests
// (evalCache.test.ts, stockfishEngine.test.ts); here every search is real.
vi.mock('./lib/evalCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/evalCache')>()),
  evalCache: { get: async () => undefined, set: () => {} },
}))

beforeEach(() => {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch
})

// react-chessboard renders a large internal DOM tree that isn't worth
// asserting against — capture the props App passes it (in particular
// onPieceDrop, so the test can play a move without simulating drag events).
let lastChessboardProps: Record<string, unknown> = {}
vi.mock('react-chessboard', () => ({
  Chessboard: (props: Record<string, unknown>) => {
    lastChessboardProps = props
    return null
  },
}))

// Each describe block below uses its own URL — the saved-game cache lives
// in fake-indexeddb, which persists across tests within this file, so
// sharing one URL would let a later test load an earlier test's already-
// saved (and differently-analyzed) tree instead of parsing/analyzing fresh.
function makeGame(url: string): ChesscomGame {
  return {
    pgn: '1. e4 e5 *',
    url,
    end_time: 1700000000,
    time_control: '600',
    white: { username: 'alice', result: 'win' },
    black: { username: 'bob', result: 'checkmated' },
  }
}

// Responds to every `go depth` command with a fixed eval/best-move line, so
// both the initial batch analysis and any on-demand evaluateFen calls
// (analyze-as-you-go, best-move/hint) resolve deterministically.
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
    const infoEvent = { data: 'info depth 10 score cp 77 pv e2e4' } as MessageEvent
    const bestmoveEvent = { data: 'bestmove e2e4' } as MessageEvent
    queueMicrotask(() => {
      this.listeners.forEach((l) => l(infoEvent))
      this.listeners.forEach((l) => l(bestmoveEvent))
    })
  }
  terminate(): void {}
}

describe('App — analyze-as-you-go', () => {
  let originalWorker: typeof Worker

  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/analyze-as-you-go')])
    originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = RespondingFakeWorker
  })

  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it('evaluates a brand-new hypothetical move, not just replayed mainline moves', async () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))

    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))

    // Wait for the initial mainline batch analysis to finish (this short
    // fixture's only two moves are both book-ply, so a clean summary shows).
    await screen.findByText(/no notable blunders/i)

    expect(lastChessboardProps.onPieceDrop).toBeTruthy()
    const onPieceDrop = lastChessboardProps.onPieceDrop as (from: string, to: string) => boolean

    // d4 is NOT the actual game's first move (e4) — a genuinely new node.
    // Replaying an existing mainline move wouldn't exercise the bug this
    // guards: analyzeVariationMove used to look up the node via a treeRef
    // that's still the *previous* tree at the moment it's called (synced
    // by an effect that runs after commit), so a brand-new node's id was
    // always missing from it and analysis silently never ran.
    await act(async () => {
      onPieceDrop('d2', 'd4')
    })

    // Black is to move after d4, so the raw +0.77 gets sign-flipped to
    // White's perspective (see normalizeToWhitePerspective).
    await waitFor(() => {
      expect(screen.getByText('-0.8')).toBeTruthy()
    })
  })
})

describe('App — variation moves are judged from the right side', () => {
  let originalWorker: typeof Worker

  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/variation-side')])
    originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = RespondingFakeWorker
  })

  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it("charges a White variation move's loss to White", async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
    await screen.findByText(/no notable blunders/i)

    // From the final position (after 1...e5, White to move), play 2.d4.
    fireEvent.click(screen.getByRole('button', { name: 'e5' }))
    const onPieceDrop = lastChessboardProps.onPieceDrop as (from: string, to: string) => boolean
    await act(async () => {
      onPieceDrop('d2', 'd4')
    })

    // The fake scores +0.77 for the side to move: +0.77 before 2.d4, -0.77 after — a loss
    // for White. Judged as if Black had moved, it would read as a gain and say nothing.
    await waitFor(() => {
      expect(document.querySelector('.move-card-loss')?.textContent).toBe('−1.5')
    })
  })
})

describe('App — progressive analysis', () => {
  // Answers only the first `answerFirst` searches straight away; every later
  // one is held until release() — simulating a batch analysis that's still
  // grinding through the rest of the game. Counted across all workers, since
  // the engine spreads searches over a pool of them.
  class HoldingFakeWorker {
    static answerFirst = 2
    static searches = 0
    static held: Array<() => void> = []
    static release(): void {
      const pending = HoldingFakeWorker.held
      HoldingFakeWorker.held = []
      pending.forEach((answer) => answer())
    }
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
      HoldingFakeWorker.searches += 1
      const answer = () => {
        const info = { data: 'info depth 10 score cp 77 pv e2e4' } as MessageEvent
        const bestmove = { data: 'bestmove e2e4' } as MessageEvent
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      }
      if (HoldingFakeWorker.searches <= HoldingFakeWorker.answerFirst) queueMicrotask(answer)
      else HoldingFakeWorker.held.push(answer)
    }
    terminate(): void {}
  }

  let originalWorker: typeof Worker

  beforeEach(() => {
    originalWorker = globalThis.Worker
    HoldingFakeWorker.held = []
    HoldingFakeWorker.searches = 0
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = HoldingFakeWorker
  })

  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  async function openGame(url: string, pgn?: string) {
    vi.mocked(fetchRecentGames).mockResolvedValue([{ ...makeGame(url), ...(pgn ? { pgn } : {}) }])
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
  }

  it("shows an analyzed move's eval while later moves are still being analyzed", async () => {
    // Search 1 is the starting position, search 2 is 1.e4; 1...e5 is held.
    await openGame('https://chess.com/game/progressive-eval')
    await screen.findByText(/analyzing/i)

    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))

    // Black to move after 1.e4, so the raw +0.77 reads as -0.8 for White.
    await waitFor(() => {
      expect(screen.getByLabelText('Evaluation: -0.8')).toBeTruthy()
    })
    expect(screen.getByText(/analyzing/i)).toBeTruthy()

    // Releasing lets the next held searches start (the rest of the quick
    // pass, then the full-depth one); keep releasing until all are through.
    await waitFor(() => {
      act(() => HoldingFakeWorker.release())
      expect(screen.queryByText(/analyzing/i)).toBeNull()
    })
  })

  it("judges a variation move against its parent's eval even when the batch hasn't reached the parent yet", async () => {
    // Searches 1-2 (start position, 1.e4) answer; 1...e5 is held, so 2...Nc6 isn't analyzed
    // yet when a new move is played from it.
    await openGame('https://chess.com/game/progressive-unanalyzed-parent', '1. e4 e5 2. Nf3 Nc6 *')
    await screen.findByText(/analyzing/i)

    fireEvent.click(screen.getByRole('button', { name: 'Nc6' }))
    const onPieceDrop = lastChessboardProps.onPieceDrop as (from: string, to: string) => boolean
    await act(async () => {
      onPieceDrop('f1', 'c4')
    })

    for (let i = 0; i < 6; i++) {
      await act(async () => {
        HoldingFakeWorker.release()
      })
    }
    await waitFor(() => expect(screen.queryByText(/analyzing/i)).toBeNull())

    // Every search scores +0.77 for the side to move: +0.77 before 3.Bc4 (White to move),
    // -0.77 after it. Judged against the real parent eval that's ~1.5 pawns lost; against a
    // missing one (treated as 0.00) it would read ~0.8.
    fireEvent.click(screen.getByRole('button', { name: '3. Bc4' }))
    await waitFor(() => expect(document.querySelector('.move-card-loss')?.textContent).toBe('−1.5'))
  })

  it('keeps a variation played mid-analysis once the analysis finishes', async () => {
    await openGame('https://chess.com/game/progressive-variation')
    await screen.findByText(/analyzing/i)

    const onPieceDrop = lastChessboardProps.onPieceDrop as (from: string, to: string) => boolean
    await act(async () => {
      onPieceDrop('d2', 'd4')
    })
    expect(screen.getByRole('button', { name: '1. d4' })).toBeTruthy()

    // Release the held mainline search, then the variation's own (queued behind it).
    await act(async () => {
      HoldingFakeWorker.release()
    })
    await act(async () => {
      HoldingFakeWorker.release()
    })
    await waitFor(() => expect(screen.queryByText(/analyzing/i)).toBeNull())

    expect(screen.getByRole('button', { name: '1. d4' })).toBeTruthy()
  })
})

describe('App — quick preview pass, then full depth', () => {
  // Scores the quick preview pass (depth 10) differently from the full-depth
  // one, and holds every full-depth search until release() — so the test
  // can look at the game between the two passes.
  class TwoDepthFakeWorker {
    static held: Array<() => void> = []
    static release(): void {
      const pending = TwoDepthFakeWorker.held
      TwoDepthFakeWorker.held = []
      pending.forEach((answer) => answer())
    }
    private listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      const depth = command.match(/^go depth (\d+)/)?.[1]
      if (!depth) return
      const preview = depth === '10'
      const answer = () => {
        const info = { data: `info depth ${depth} score cp ${preview ? 10 : 77} pv e2e4` } as MessageEvent
        const bestmove = { data: 'bestmove e2e4' } as MessageEvent
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      }
      if (preview) queueMicrotask(answer)
      else TwoDepthFakeWorker.held.push(answer)
    }
    terminate(): void {}
  }

  let originalWorker: typeof Worker
  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/preview-then-deep')])
    originalWorker = globalThis.Worker
    TwoDepthFakeWorker.held = []
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = TwoDepthFakeWorker
  })
  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it('shows the preview evals first, replaces them at full depth, and only then summarizes', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))

    await screen.findByText(/analyzing deeper/i)
    // No summary from the preview pass alone (it shows at the start position).
    expect(screen.queryByText(/no notable blunders/i)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    // Black to move after 1.e4: the preview's raw +0.10 reads as -0.1 for White.
    await waitFor(() => expect(screen.getByLabelText('Evaluation: -0.1')).toBeTruthy())

    // Each release lets the next held full-depth searches start; keep
    // releasing until the whole pass is through.
    await waitFor(() => {
      act(() => TwoDepthFakeWorker.release())
      expect(screen.queryByText(/analyzing/i)).toBeNull()
    })
    expect(screen.getByLabelText('Evaluation: -0.8')).toBeTruthy()

    act(() => {
      fireEvent.keyDown(window, { key: 'ArrowLeft' })
    })
    expect(await screen.findByText(/no notable blunders/i)).toBeTruthy()
  })
})

describe('App — full-depth pass fails after the preview finished', () => {
  // Answers the quick preview pass (depth 10); every full-depth search
  // crashes its worker instead — the pool runs out of workers and the deep
  // pass fails with the preview's provisional results on screen.
  class DeepCrashFakeWorker {
    private listeners: Array<(e: MessageEvent) => void> = []
    onerror: (() => void) | null = null
    addEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners.push(cb)
    }
    removeEventListener(_type: string, cb: (e: MessageEvent) => void): void {
      this.listeners = this.listeners.filter((l) => l !== cb)
    }
    postMessage(command: string): void {
      const depth = command.match(/^go depth (\d+)/)?.[1]
      if (!depth) return
      if (depth !== '10') {
        queueMicrotask(() => this.onerror?.())
        return
      }
      const info = { data: 'info depth 10 score cp 10 pv e2e4' } as MessageEvent
      const bestmove = { data: 'bestmove e2e4' } as MessageEvent
      queueMicrotask(() => {
        this.listeners.forEach((l) => l(info))
        this.listeners.forEach((l) => l(bestmove))
      })
    }
    terminate(): void {}
  }

  let originalWorker: typeof Worker
  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/deep-pass-fails')])
    originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = DeepCrashFakeWorker
  })
  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it("drops the preview's provisional tags and evals, and disables Hint/Best move on them", async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))

    expect(await screen.findByText(/engine analysis unavailable/i)).toBeTruthy()
    const e4 = screen.getByRole('button', { name: '1. e4' })
    expect(e4.className).not.toMatch(/tag-/)
    expect(screen.getByRole('button', { name: 'e5' }).className).not.toMatch(/tag-/)

    fireEvent.click(e4)
    expect(screen.queryByLabelText(/Evaluation: -0.1/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Hint' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Reveal best move' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('App — Best move vs Hint buttons', () => {
  let originalWorker: typeof Worker

  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/best-move-vs-hint')])
    originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = RespondingFakeWorker
  })

  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  async function openGame() {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
    await screen.findByText(/no notable blunders/i)
  }

  it('Hint highlights the piece but does not play the move', async () => {
    await openGame()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    })

    await waitFor(() => {
      expect(lastChessboardProps.customSquareStyles).toBeTruthy()
    })
    // The board must still be sitting at the starting position — Hint only
    // points at the piece, it never plays the move for the player.
    expect(lastChessboardProps.position).toBe(STARTING_FEN)
  })

  it('Best move highlights the piece AND plays the move', async () => {
    await openGame()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reveal best move' }))
    })

    await waitFor(() => {
      expect(lastChessboardProps.customSquareStyles).toBeTruthy()
    })
    expect(lastChessboardProps.position).not.toBe(STARTING_FEN)
  })
})

describe('App — Best move critiques the viewed move, not a reply to it', () => {
  // Always suggests Nc6 (UCI b8c6) — legal for Black immediately after
  // 1.e4 (the position BEFORE e5, the move under test), which is what
  // lets this test tell "critiqued e5's parent" apart from "replied to
  // e5" by checking the resulting board position.
  class FixedMoveFakeWorker {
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
      const bestmoveEvent = { data: 'bestmove b8c6' } as MessageEvent
      queueMicrotask(() => this.listeners.forEach((l) => l(bestmoveEvent)))
    }
    terminate(): void {}
  }

  let originalWorker: typeof Worker

  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/critique-viewed-move')])
    originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = FixedMoveFakeWorker
  })

  afterEach(() => {
    globalThis.Worker = originalWorker
  })

  it('reveals the alternative to the viewed move (branching from its parent), not a reply to it', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
    await screen.findByText(/no notable blunders/i)

    // View e5 (Black's move) — Best move should show what Black should
    // have played INSTEAD of e5 (computed from the position after just
    // 1.e4), not the best White reply to e5.
    fireEvent.click(screen.getByRole('button', { name: 'e5' }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reveal best move' }))
    })

    const chess = new Chess()
    chess.move('e4')
    chess.move('Nc6')
    const expectedFen = chess.fen()

    await waitFor(() => {
      expect(lastChessboardProps.position).toBe(expectedFen)
    })
  })
})

describe('App — move sounds only play when the current move actually changes', () => {
  let originalWorker: typeof Worker
  let playSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/sound-no-op-guard')])
    originalWorker = globalThis.Worker
    // @ts-expect-error -- test stub, only implements what StockfishEngine uses
    globalThis.Worker = RespondingFakeWorker
    playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play')
  })

  afterEach(() => {
    globalThis.Worker = originalWorker
    playSpy.mockRestore()
  })

  async function openGame() {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
    await screen.findByText(/no notable blunders/i)
  }

  it('does not replay a sound when an arrow key is pressed at the end of the line', async () => {
    await openGame()

    // Jump straight to the end of this 2-ply game (e4 e5) — a real
    // navigation, so it's expected to play e5's sound once.
    act(() => {
      fireEvent.keyDown(window, { key: 'ArrowDown' })
    })
    await waitFor(() => expect(playSpy).toHaveBeenCalled())
    const callsAtEnd = playSpy.mock.calls.length

    // Already at the end of the line — nothing to move to, so no sound
    // (this is the checkmate-at-the-end bug: repeatedly pressing the
    // forward arrow used to keep replaying the last move's sound).
    act(() => {
      fireEvent.keyDown(window, { key: 'ArrowRight' })
      fireEvent.keyDown(window, { key: 'ArrowDown' })
    })
    expect(playSpy.mock.calls.length).toBe(callsAtEnd)
  })

  it('does not replay a sound when re-clicking the already-current move in the move list', async () => {
    await openGame()

    fireEvent.click(screen.getByRole('button', { name: 'e5' }))
    await waitFor(() => expect(playSpy).toHaveBeenCalled())
    const callsAfterFirstClick = playSpy.mock.calls.length

    fireEvent.click(screen.getByRole('button', { name: 'e5' }))
    expect(playSpy.mock.calls.length).toBe(callsAfterFirstClick)
  })
})

describe('App — favorites', () => {
  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/favorites')])
  })

  it('toggling the favorite button in the game list persists across a re-render', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))

    const favoriteButton = await screen.findByRole('button', { name: 'Add favorite' })
    fireEvent.click(favoriteButton)

    expect(await screen.findByRole('button', { name: 'Remove favorite' })).toBeTruthy()
  })
})

describe('App — Back to games', () => {
  beforeEach(() => {
    vi.stubGlobal('Worker', RespondingFakeWorker)
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://chess.com/game/back-to-games')])
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns to the same list, keeping its favorites filter', async () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))

    const addFavorite = await screen.findByRole('button', { name: 'Add favorite' })
    // Let the list's own favorites load (IndexedDB) land first, so it can't
    // overwrite the toggle below.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    fireEvent.click(addFavorite)
    await screen.findByRole('button', { name: 'Remove favorite' })
    fireEvent.click(screen.getByRole('checkbox', { name: /favorites only/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }))
    await screen.findByText(/vs bob/i)
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /back to games/i }))

    expect(await screen.findByRole('button', { name: 'Review' })).toBeTruthy()
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /favorites only/i }).checked).toBe(true)
    expect(screen.queryByText(/vs bob/i)).toBeNull()
  })
})

describe('App — deep link from the Chess.com review extension', () => {
  function setSearch(search: string) {
    window.history.replaceState({}, '', `/${search}`)
  }

  beforeEach(() => {
    // fetchRecentGames' mock call history otherwise accumulates across the
    // whole file (no global clearMocks), which would make the "not called"
    // assertion below flaky depending on what ran before this describe.
    vi.mocked(fetchRecentGames).mockClear()
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('auto-loads the username and opens the matching game when both params are present', async () => {
    setSearch('?chesscomUser=alice&gameId=222')
    vi.mocked(fetchRecentGames).mockResolvedValue([
      makeGame('https://www.chess.com/game/live/111'),
      makeGame('https://www.chess.com/game/live/222'),
    ])

    render(<App />)

    // Jumps straight into the game view — no manual search step, no game list shown.
    await screen.findByText(/vs bob/i)
    // The list stays mounted underneath (for an instant Back), but hidden.
    expect(screen.queryByRole('textbox', { name: /chess.com username/i })).toBeNull()
  })

  it('falls back to the game list with a notice when the game ID is not found', async () => {
    setSearch('?chesscomUser=alice&gameId=999')
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://www.chess.com/game/live/111')])

    render(<App />)

    await screen.findByText(/couldn't find that game/i)
    // Still lands on the normal game list, not a dead end.
    expect(screen.getByRole('button', { name: 'Review' })).toBeTruthy()
  })

  it('behaves exactly as before when no deep-link params are present', () => {
    render(<App />)

    expect(screen.getByLabelText(/chess.com username/i)).toBeTruthy()
    expect(fetchRecentGames).not.toHaveBeenCalled()
  })

  it('clears the "not found" notice once a subsequent manual search runs', async () => {
    setSearch('?chesscomUser=alice&gameId=999')
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://www.chess.com/game/live/111')])

    render(<App />)

    await screen.findByText(/couldn't find that game/i)

    // A completely different manual search should clear the stale notice,
    // not carry it over onto an unrelated game list.
    vi.mocked(fetchRecentGames).mockResolvedValue([makeGame('https://www.chess.com/game/live/333')])
    fireEvent.change(screen.getByLabelText(/chess.com username/i), { target: { value: 'carol' } })
    fireEvent.click(screen.getByRole('button', { name: /load games/i }))

    await screen.findByRole('button', { name: 'Review' })
    expect(screen.queryByText(/couldn't find that game/i)).toBeNull()
  })
})
