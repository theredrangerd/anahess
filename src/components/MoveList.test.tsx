import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MoveList } from './MoveList'
import { createTreeFromMainline, addMove } from '../lib/gameTree'

const FEN_1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_2 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
const FEN_AFTER_D4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1'
const FEN_AFTER_D4_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2'

describe('MoveList', () => {
  it('calls onSelectNode with the id of the move that was actually clicked', () => {
    const tree = createTreeFromMainline(['e4', 'e5', 'Nf3'], [FEN_1, FEN_2, FEN_3])
    const mainline = ['n1', 'n2', 'n3'] // ids assigned in tree-build order, see gameTree.ts
    const onSelectNode = vi.fn()

    render(<MoveList tree={tree} currentNodeId={tree.rootId} onSelectNode={onSelectNode} />)

    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[0])

    fireEvent.click(screen.getByRole('button', { name: 'e5' }))
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[1])

    fireEvent.click(screen.getByRole('button', { name: '2. Nf3' }))
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[2])
  })

  it('does not nest a second variation level for a move that just continues the line being explored', () => {
    // Deviate from the mainline at the root with d4, then keep playing that
    // same hypothetical line with d5. Both are one line, not a branch-off-a-branch.
    const mainlineTree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const { tree: withD4, nodeId: d4Id } = addMove(mainlineTree, mainlineTree.rootId, 'd4', FEN_AFTER_D4)
    const { tree } = addMove(withD4, d4Id, 'd5', FEN_AFTER_D4_D5)

    const { container } = render(
      <MoveList tree={tree} currentNodeId={tree.rootId} onSelectNode={vi.fn()} />
    )

    // d5 continues the same variation as d4 -> exactly one nested <ol>, not
    // a second one nested inside it for d5.
    expect(container.querySelectorAll('ol.variation-line')).toHaveLength(1)
    expect(screen.getByRole('button', { name: '1. d4' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'd5' })).toBeTruthy()
  })

  it('renders as a compact single-row strip when asked', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const { container, rerender } = render(
      <MoveList tree={tree} currentNodeId={tree.rootId} onSelectNode={vi.fn()} />
    )
    expect(container.querySelector('.move-list--compact')).toBeNull()
    rerender(<MoveList tree={tree} currentNodeId={tree.rootId} onSelectNode={vi.fn()} compact />)
    expect(container.querySelector('.move-list--compact')).not.toBeNull()
  })
})
