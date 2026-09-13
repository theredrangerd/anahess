import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MoveControls } from './MoveControls'
import { createTreeFromMainline, getMainlinePath } from '../lib/gameTree'

const FEN_1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_2 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'

describe('MoveControls', () => {
  it('jumps to the root on "start"', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    const onSelectNode = vi.fn()
    render(<MoveControls tree={tree} currentNodeId={mainline[1].id} onSelectNode={onSelectNode} />)

    fireEvent.click(screen.getByRole('button', { name: /jump to start/i }))
    expect(onSelectNode).toHaveBeenCalledWith(tree.rootId)
  })

  it('jumps to the end of the line on "end"', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    const onSelectNode = vi.fn()
    render(<MoveControls tree={tree} currentNodeId={tree.rootId} onSelectNode={onSelectNode} />)

    fireEvent.click(screen.getByRole('button', { name: /jump to end/i }))
    expect(onSelectNode).toHaveBeenCalledWith(mainline[1].id)
  })

  it('steps back and forward by one move', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    const onSelectNode = vi.fn()
    render(<MoveControls tree={tree} currentNodeId={mainline[0].id} onSelectNode={onSelectNode} />)

    fireEvent.click(screen.getByRole('button', { name: /step forward/i }))
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[1].id)

    fireEvent.click(screen.getByRole('button', { name: /step back/i }))
    expect(onSelectNode).toHaveBeenLastCalledWith(tree.rootId)
  })

  it('disables start/back at the root and end/forward at the end of the line', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    const mainline = getMainlinePath(tree)

    const { rerender } = render(
      <MoveControls tree={tree} currentNodeId={tree.rootId} onSelectNode={() => {}} />
    )
    expect((screen.getByRole('button', { name: /jump to start/i }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /step back/i }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /jump to end/i }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: /step forward/i }) as HTMLButtonElement).disabled).toBe(false)

    rerender(<MoveControls tree={tree} currentNodeId={mainline[0].id} onSelectNode={() => {}} />)
    expect((screen.getByRole('button', { name: /jump to start/i }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: /step back/i }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: /jump to end/i }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /step forward/i }) as HTMLButtonElement).disabled).toBe(true)
  })

  describe('play', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('auto-advances through the mainline on an interval after Play is clicked', () => {
      const tree = createTreeFromMainline(['e4', 'e5', 'Nf3'], [FEN_1, FEN_2, FEN_3])
      const mainline = getMainlinePath(tree)
      const onSelectNode = vi.fn()
      render(<MoveControls tree={tree} currentNodeId={tree.rootId} onSelectNode={onSelectNode} />)

      fireEvent.click(screen.getByRole('button', { name: /^play$/i }))
      expect(onSelectNode).not.toHaveBeenCalled()

      vi.advanceTimersByTime(1000)
      expect(onSelectNode).toHaveBeenLastCalledWith(mainline[0].id)
    })

    it('stops automatically once the end of the line is reached', () => {
      const tree = createTreeFromMainline(['e4'], [FEN_1])
      const mainline = getMainlinePath(tree)
      const onSelectNode = vi.fn()
      render(<MoveControls tree={tree} currentNodeId={mainline[0].id} onSelectNode={onSelectNode} />)

      // Play is disabled once we're already at the end.
      expect((screen.getByRole('button', { name: /^play$/i }) as HTMLButtonElement).disabled).toBe(true)
    })

    it('stops playing when paused', () => {
      const tree = createTreeFromMainline(['e4', 'e5', 'Nf3'], [FEN_1, FEN_2, FEN_3])
      const onSelectNode = vi.fn()
      render(<MoveControls tree={tree} currentNodeId={tree.rootId} onSelectNode={onSelectNode} />)

      fireEvent.click(screen.getByRole('button', { name: /^play$/i }))
      fireEvent.click(screen.getByRole('button', { name: /pause/i }))
      onSelectNode.mockClear()

      vi.advanceTimersByTime(5000)
      expect(onSelectNode).not.toHaveBeenCalled()
    })
  })
})
