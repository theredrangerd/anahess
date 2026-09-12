import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MoveList } from './MoveList'
import { createTreeFromMainline } from '../lib/gameTree'

const FEN_1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_2 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'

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
})
