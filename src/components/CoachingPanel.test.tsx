import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CoachingPanel } from './CoachingPanel'

describe('CoachingPanel', () => {
  it("shows the current move's explanation alongside progress while analysis is still running", () => {
    render(
      <CoachingPanel
        summary={null}
        currentMoveTag={{ tag: 'mistake', explanation: 'Bxf7+: That move loses a meaningful advantage.' }}
        analysisProgress={{ completed: 12, total: 32 }}
        engineUnavailable={false}
      />
    )
    expect(screen.getByText(/analyzing move 12\/32/i)).toBeTruthy()
    expect(screen.getByText(/loses a meaningful advantage/)).toBeTruthy()
  })

  it('hides the progress line once analysis is complete', () => {
    render(
      <CoachingPanel
        summary={{ blunders: 0, mistakes: 0, inaccuracies: 0, summaryText: 'Clean game', accuracy: { white: 90, black: 85 } }}
        currentMoveTag={null}
        analysisProgress={{ completed: 32, total: 32 }}
        engineUnavailable={false}
      />
    )
    expect(screen.queryByText(/analyzing/i)).toBeNull()
    expect(screen.getByText('Clean game')).toBeTruthy()
  })
})

describe('CoachingPanel move card', () => {
  const base = { summary: null, analysisProgress: null, engineUnavailable: false }

  it('shows the move, verdict, loss, headline and the better move', () => {
    render(
      <CoachingPanel
        {...base}
        san="Ke2"
        ply={8}
        currentMoveTag={{
          tag: 'blunder',
          explanation: 'Ke2: serious error',
          headline: 'Qxd1+ takes your queen on d1.',
          bestMove: 'Qxd5+',
          bestReason: 'Qxd5+ wins a queen.',
          lossPawns: 18,
        }}
      />
    )
    expect(screen.getByText('5. Ke2')).toBeTruthy()
    expect(screen.getByText('Blunder')).toBeTruthy()
    expect(screen.getByText('−18.0')).toBeTruthy()
    expect(screen.getByText('Qxd1+ takes your queen on d1.')).toBeTruthy()
    expect(screen.getByText('Qxd5+')).toBeTruthy()
    expect(screen.getByText('Qxd5+ wins a queen.')).toBeTruthy()
  })

  it('numbers Black moves with an ellipsis and offers Play it only when given a handler', () => {
    const onPlayBest = vi.fn()
    const coaching = { tag: 'mistake' as const, explanation: 'x', headline: 'h', bestMove: 'Nf6' }
    const { rerender } = render(<CoachingPanel {...base} san="a6" ply={9} currentMoveTag={coaching} />)
    expect(screen.getByText('5… a6')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Play it' })).toBeNull()
    rerender(<CoachingPanel {...base} san="a6" ply={9} currentMoveTag={coaching} onPlayBest={onPlayBest} />)
    fireEvent.click(screen.getByRole('button', { name: 'Play it' }))
    expect(onPlayBest).toHaveBeenCalled()
  })

  it('reveals the mating sequence on demand, numbered from the reply', () => {
    render(
      <CoachingPanel
        {...base}
        san="a3"
        ply={8}
        currentMoveTag={{
          tag: 'blunder',
          explanation: 'x',
          headline: 'This lets {opp} force checkmate in 2.',
          mateIn: 2,
          mateLine: ['Rd1+', 'Kg2', 'Rd2#'],
        }}
      />
    )
    expect(screen.queryByText(/Rd2#/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /show the mate/i }))
    expect(screen.getByText('5… Rd1+ 6. Kg2 Rd2#')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /hide the mate/i }))
    expect(screen.queryByText(/Rd2#/)).toBeNull()
  })

  it('has no better-move row for a good move', () => {
    render(
      <CoachingPanel {...base} san="Nf3" ply={4} currentMoveTag={{ tag: 'good', explanation: 'ok', headline: 'A solid, reasonable move.' }} />
    )
    expect(screen.queryByText(/Better was/)).toBeNull()
  })

  it('prompts to step through the game when no move is selected', () => {
    render(<CoachingPanel {...base} currentMoveTag={null} />)
    expect(screen.getByText(/step through the game/i)).toBeTruthy()
  })

  it('shows the motif chip and mistake navigation', () => {
    const onNext = vi.fn()
    render(
      <CoachingPanel
        {...base}
        san="a3"
        ply={8}
        currentMoveTag={{ tag: 'mistake', explanation: 'x', headline: 'h', motif: 'fork' }}
        mistakes={{ total: 5, position: 2, onNext }}
      />
    )
    expect(screen.getByText('Allowed a fork')).toBeTruthy()
    expect(screen.getByText('2 of 5')).toBeTruthy()
    expect((screen.getByRole('button', { name: /previous mistake/i }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /next mistake/i }))
    expect(onNext).toHaveBeenCalled()
  })

  it('counts mistakes to review when the viewed move is not one, and hides the row with none', () => {
    const { rerender } = render(
      <CoachingPanel {...base} currentMoveTag={null} mistakes={{ total: 3, position: null }} />
    )
    expect(screen.getByText('3 to review')).toBeTruthy()
    rerender(<CoachingPanel {...base} currentMoveTag={null} mistakes={{ total: 0, position: null }} />)
    expect(screen.queryByRole('navigation', { name: /review mistakes/i })).toBeNull()
  })

  it("says their, not your, when the viewed move was the opponent's", () => {
    const coaching = {
      tag: 'mistake' as const,
      explanation: 'x',
      headline: 'Kxh2 takes {my} knight on h2.',
      bestMove: 'gxf4',
      bestReason: 'gxf4 moves {my} knight out of danger.',
    }
    // Ply 43 is Black's 22nd move; the player is White.
    const { rerender } = render(<CoachingPanel {...base} san="Bb5" ply={43} viewerColor="white" currentMoveTag={coaching} />)
    expect(screen.getByText('Kxh2 takes their knight on h2.')).toBeTruthy()
    expect(screen.getByText('gxf4 moves their knight out of danger.')).toBeTruthy()
    // The same move, viewed by Black, is the player's own.
    rerender(<CoachingPanel {...base} san="Bb5" ply={43} viewerColor="black" currentMoveTag={coaching} />)
    expect(screen.getByText('Kxh2 takes your knight on h2.')).toBeTruthy()
  })

  it('shows how the game went at the start, then gets out of the way of the move feedback', () => {
    const summary = { blunders: 0, mistakes: 1, inaccuracies: 0, summaryText: 'A tight game.', accuracy: { white: 90, black: 85 } }
    const { rerender } = render(<CoachingPanel {...base} summary={summary} currentMoveTag={null} />)
    expect(screen.getByText('A tight game.')).toBeTruthy()
    rerender(
      <CoachingPanel {...base} summary={summary} san="e4" ply={0} currentMoveTag={{ tag: 'good', explanation: 'x', headline: 'Solid.' }} />
    )
    expect(screen.queryByText('A tight game.')).toBeNull()
    expect(screen.getByText('Solid.')).toBeTruthy()
  })

  it('shows the big graph at the start and a slim one once a move is selected', () => {
    const renderGraph = (variant: 'large' | 'strip') => <div data-testid="graph">{variant}</div>
    const { rerender } = render(<CoachingPanel {...base} currentMoveTag={null} renderGraph={renderGraph} />)
    expect(screen.getByTestId('graph').textContent).toBe('large')
    rerender(
      <CoachingPanel {...base} san="e4" ply={0} renderGraph={renderGraph} currentMoveTag={{ tag: 'good', explanation: 'x', headline: 'h' }} />
    )
    expect(screen.getByTestId('graph').textContent).toBe('strip')
  })
})
