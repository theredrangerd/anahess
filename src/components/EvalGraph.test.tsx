import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { EvalGraph } from './EvalGraph'
import { createTreeFromMainline, getMainlinePath, attachEval, attachCoaching } from '../lib/gameTree'
import type { MoveTag } from '../types'

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const SANS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']

function treeWith(cps: (number | null)[], tags: Partial<Record<number, MoveTag>> = {}) {
  let tree = createTreeFromMainline(SANS, SANS.map(() => FEN))
  const mainline = getMainlinePath(tree)
  cps.forEach((cp, i) => {
    if (cp !== null) tree = attachEval(tree, mainline[i].id, { evalCp: cp, bestMove: 'e4' })
  })
  for (const [ply, tag] of Object.entries(tags)) {
    tree = attachCoaching(tree, mainline[Number(ply)].id, { tag: tag!, explanation: '' })
  }
  return { tree, mainline }
}

// jsdom has no layout, so give the graph a 400px-wide box starting at x=0.
function sizeGraph(svg: Element) {
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 112, right: 400, bottom: 112, x: 0, y: 0, toJSON: () => ({}) })
}

// jsdom's pointer events drop clientX/buttons, so send mouse events under the pointer names.
function pointer(svg: Element, type: 'pointerdown' | 'pointermove', init: { clientX: number; buttons?: number }) {
  fireEvent(svg, new MouseEvent(type, { bubbles: true, clientY: 0, ...init }))
}

describe('EvalGraph', () => {
  it('draws nothing until a move beyond the start is analyzed', () => {
    const { tree } = treeWith([null, null, null, null, null, null])
    const { container } = render(<EvalGraph tree={tree} currentNodeId={tree.rootId} onSelectNode={() => {}} variant="large" />)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('draws the curve and a marker once analysis has produced data', () => {
    const { tree } = treeWith([30, 20, 60, 40, 90, 120])
    const { container } = render(<EvalGraph tree={tree} currentNodeId={tree.rootId} onSelectNode={() => {}} variant="large" />)
    expect(screen.getByRole('img', { name: /evaluation graph/i })).toBeTruthy()
    expect(container.querySelector('.eval-graph-white')?.getAttribute('d')).toMatch(/^M/)
    expect(container.querySelector('.eval-graph-marker')).toBeTruthy()
  })

  it("dots only the player's own mistakes", () => {
    // Ply 2 (White) and ply 3 (Black) are both mistakes.
    const { tree } = treeWith([0, 0, 0, 0, 0, 0], { 2: 'mistake', 3: 'blunder', 4: 'good' })
    const { container, rerender } = render(
      <EvalGraph tree={tree} currentNodeId={tree.rootId} onSelectNode={() => {}} playerColor="white" variant="large" />
    )
    expect(container.querySelectorAll('.eval-graph-dot')).toHaveLength(1)
    rerender(<EvalGraph tree={tree} currentNodeId={tree.rootId} onSelectNode={() => {}} playerColor="black" variant="large" />)
    expect(container.querySelectorAll('.eval-graph-dot')).toHaveLength(1)
    rerender(<EvalGraph tree={tree} currentNodeId={tree.rootId} onSelectNode={() => {}} variant="large" />)
    expect(container.querySelectorAll('.eval-graph-dot')).toHaveLength(2)
  })

  it('jumps to the move under the pointer, once per move while dragging', () => {
    const { tree, mainline } = treeWith([0, 0, 0, 0, 0, 0])
    const onSelectNode = vi.fn()
    render(<EvalGraph tree={tree} currentNodeId={tree.rootId} onSelectNode={onSelectNode} variant="large" />)
    const svg = screen.getByRole('img')
    sizeGraph(svg)

    // 7 points (start + 6 moves) across x = 6..394: the far right is the last move.
    pointer(svg, 'pointerdown', { clientX: 400, buttons: 1 })
    expect(onSelectNode).toHaveBeenLastCalledWith(mainline[5].id)

    // Staying on the same point doesn't re-fire; moving to another does.
    pointer(svg, 'pointermove', { clientX: 398, buttons: 1 })
    expect(onSelectNode).toHaveBeenCalledTimes(1)
    pointer(svg, 'pointermove', { clientX: 0, buttons: 1 })
    expect(onSelectNode).toHaveBeenLastCalledWith(tree.rootId)
    expect(onSelectNode).toHaveBeenCalledTimes(2)
  })

  it('ignores hovering without a pressed button', () => {
    const { tree } = treeWith([0, 0, 0, 0, 0, 0])
    const onSelectNode = vi.fn()
    render(<EvalGraph tree={tree} currentNodeId={tree.rootId} onSelectNode={onSelectNode} variant="strip" />)
    const svg = screen.getByRole('img')
    sizeGraph(svg)
    pointer(svg, 'pointermove', { clientX: 200, buttons: 0 })
    expect(onSelectNode).not.toHaveBeenCalled()
  })
})
