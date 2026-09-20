import { describe, it, expect } from 'vitest'
import {
  STARTING_FEN,
  createTreeFromMainline,
  addMove,
  getPath,
  getMainlinePath,
  attachEval,
  attachCoaching,
  referenceNodeForReveal,
  destinationSquareForNode,
} from './gameTree'

const FEN_AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_AFTER_E4_C5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'

describe('createTreeFromMainline', () => {
  it('builds a root node plus one mainline node per move', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    expect(Object.keys(tree.nodes)).toHaveLength(3)
    expect(tree.nodes[tree.rootId].fen).toBe(STARTING_FEN)
    expect(tree.nodes[tree.rootId].san).toBeNull()
  })

  it('marks every mainline node as isMainline and chains them by parentId/childIds', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    expect(mainline.map((n) => n.san)).toEqual(['e4', 'e5'])
    expect(mainline.every((n) => n.isMainline)).toBe(true)
    expect(mainline[0].parentId).toBe(tree.rootId)
    expect(mainline[1].parentId).toBe(mainline[0].id)
  })
})

describe('addMove', () => {
  it('adds a new non-mainline child under the given parent', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const { tree: next, nodeId } = addMove(tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)

    expect(next.nodes[nodeId].san).toBe('c5')
    expect(next.nodes[nodeId].isMainline).toBe(false)
    expect(next.nodes[mainline[0].id].childIds).toContain(nodeId)
    expect(next.nodes[mainline[0].id].childIds).toContain(mainline[1].id)
  })

  it('reuses an existing child instead of duplicating it when replayed', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const first = addMove(tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)
    const second = addMove(first.tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)

    expect(second.nodeId).toBe(first.nodeId)
    expect(Object.keys(second.tree.nodes)).toHaveLength(Object.keys(first.tree.nodes).length)
  })

  it('does not mutate the tree passed in', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const before = Object.keys(tree.nodes).length
    addMove(tree, mainline[0].id, 'c5', FEN_AFTER_E4_C5)
    expect(Object.keys(tree.nodes)).toHaveLength(before)
  })
})

describe('getPath', () => {
  it('returns nodes from the root up to and including the given node', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const path = getPath(tree, mainline[1].id)
    expect(path.map((n) => n.san)).toEqual([null, 'e4', 'e5'])
  })
})

describe('referenceNodeForReveal', () => {
  // Best-move/hint should critique the move actually played — showing what
  // should have been played INSTEAD of it, chess.com-style — not suggest a
  // reply to it. That means the position to evaluate is the parent's (the
  // position before the viewed move), not the viewed node's own.
  it('returns the parent of a played move', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    expect(referenceNodeForReveal(tree, mainline[1].id).id).toBe(mainline[0].id)
  })

  // The root has no move leading to it to critique — there's nothing
  // "played" yet, so it's its own reference (the best move to play now).
  it('returns the root itself when viewing the start of the game', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    expect(referenceNodeForReveal(tree, tree.rootId).id).toBe(tree.rootId)
  })
})

describe('destinationSquareForNode', () => {
  it('returns the square the move landed on, for the on-board badge overlay', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    expect(destinationSquareForNode(tree, mainline[0].id)).toBe('e4')
    expect(destinationSquareForNode(tree, mainline[1].id)).toBe('e5')
  })

  it('resolves a knight move to its actual destination, not a same-square coincidence', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const withKnight = addMove(
      tree,
      mainline[1].id,
      'Nf3',
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
    )
    expect(destinationSquareForNode(withKnight.tree, withKnight.nodeId)).toBe('f3')
  })

  // The root has no move leading to it, so there's no square to badge.
  it('returns undefined for the root node', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    expect(destinationSquareForNode(tree, tree.rootId)).toBeUndefined()
  })
})

describe('attachEval and attachCoaching', () => {
  it('sets eval and coaching on the given node without touching others', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_AFTER_E4, FEN_AFTER_E4_E5])
    const mainline = getMainlinePath(tree)
    const evalResult = { evalCp: 20, bestMove: 'e4' }
    const withEval = attachEval(tree, mainline[0].id, evalResult)
    const withCoaching = attachCoaching(withEval, mainline[0].id, {
      tag: 'best' as const,
      explanation: '',
    })

    expect(withCoaching.nodes[mainline[0].id].eval).toEqual(evalResult)
    expect(withCoaching.nodes[mainline[0].id].coached).toEqual({ tag: 'best', explanation: '' })
    expect(withCoaching.nodes[mainline[1].id].eval).toBeUndefined()
  })
})
