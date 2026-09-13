import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import App from './App'
import { fetchRecentGames } from './lib/chesscomApi'
import { STARTING_FEN } from './lib/gameTree'
import type { ChesscomGame } from './types'

vi.mock('./lib/chesscomApi', () => ({ fetchRecentGames: vi.fn() }))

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

const GAME: ChesscomGame = {
  pgn: '1. e4 e5 *',
  url: 'https://chess.com/game/1',
  end_time: 1700000000,
  time_control: '600',
  white: { username: 'alice', result: 'win' },
  black: { username: 'bob', result: 'checkmated' },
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
    vi.mocked(fetchRecentGames).mockResolvedValue([GAME])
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

    fireEvent.click(await screen.findByRole('button', { name: /alice.*bob/i }))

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

describe('App — Best move vs Hint buttons', () => {
  let originalWorker: typeof Worker

  beforeEach(() => {
    vi.mocked(fetchRecentGames).mockResolvedValue([GAME])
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
    fireEvent.click(await screen.findByRole('button', { name: /alice.*bob/i }))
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
