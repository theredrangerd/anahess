import { describe, it, expect } from 'vitest'
import { isEditableTarget, nextNodeForKey, mistakeNodeIds, adjacentMistake, mistakePosition } from './moveNavigation'
import { createTreeFromMainline, addMove, getMainlinePath, attachCoaching } from './gameTree'
import type { GameTree, MoveTag } from '../types'

const FEN_1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const FEN_2 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const FEN_AFTER_C5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'

describe('nextNodeForKey', () => {
  it('moves to the child node on ArrowRight', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowRight', tree, tree.rootId)).toBe(mainline[0].id)
  })

  it('moves to the parent node on ArrowLeft', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowLeft', tree, mainline[0].id)).toBe(tree.rootId)
  })

  it('stays put on ArrowLeft at the root', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    expect(nextNodeForKey('ArrowLeft', tree, tree.rootId)).toBe(tree.rootId)
  })

  it('stays put on ArrowRight at the end of the line', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowRight', tree, mainline[0].id)).toBe(mainline[0].id)
  })

  it('follows the first child, even into a variation, on ArrowRight', () => {
    let tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    const variation = addMove(tree, mainline[0].id, 'c5', FEN_AFTER_C5)
    tree = variation.tree
    // The mainline move (e5) was added first, so it's still childIds[0].
    expect(nextNodeForKey('ArrowRight', tree, mainline[0].id)).toBe(mainline[1].id)
  })

  it('returns null for keys other than the arrow keys', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    expect(nextNodeForKey('a', tree, tree.rootId)).toBeNull()
  })

  it('jumps to the root on ArrowUp, from anywhere in the line', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowUp', tree, mainline[1].id)).toBe(tree.rootId)
  })

  it('stays put on ArrowUp at the root', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    expect(nextNodeForKey('ArrowUp', tree, tree.rootId)).toBe(tree.rootId)
  })

  it('jumps to the end of the line on ArrowDown, from anywhere in the line', () => {
    const tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowDown', tree, tree.rootId)).toBe(mainline[1].id)
  })

  it('stays put on ArrowDown at the end of the line', () => {
    const tree = createTreeFromMainline(['e4'], [FEN_1])
    const mainline = getMainlinePath(tree)
    expect(nextNodeForKey('ArrowDown', tree, mainline[0].id)).toBe(mainline[0].id)
  })

  it('follows the current variation, not the mainline, on ArrowDown', () => {
    let tree = createTreeFromMainline(['e4', 'e5'], [FEN_1, FEN_2])
    const mainline = getMainlinePath(tree)
    const variation = addMove(tree, mainline[0].id, 'c5', FEN_AFTER_C5)
    tree = variation.tree
    expect(nextNodeForKey('ArrowDown', tree, variation.nodeId)).toBe(variation.nodeId)
    // From further up the branch point, ArrowDown still follows the
    // mainline (first child), since that's the line we're "in" there.
    expect(nextNodeForKey('ArrowDown', tree, mainline[0].id)).toBe(mainline[1].id)
  })
})

describe('isEditableTarget', () => {
  it('returns true for an input element', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true)
  })

  it('returns true for a textarea element', () => {
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true)
  })

  it('returns true for a contenteditable element', () => {
    const div = document.createElement('div')
    div.setAttribute('contenteditable', 'true')
    expect(isEditableTarget(div)).toBe(true)
  })

  it('returns false for a plain element', () => {
    expect(isEditableTarget(document.createElement('div'))).toBe(false)
  })

  it('returns false for null', () => {
    expect(isEditableTarget(null)).toBe(false)
  })
})

describe('mistake navigation', () => {
  // Eight plies: White's moves are plies 0,2,4,6 and Black's are 1,3,5,7.
  const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'd6']
  const fens = moves.map(() => FEN_1)

  function treeWithTags(tags: Record<number, MoveTag>): GameTree {
    let tree = createTreeFromMainline(moves, fens)
    const mainline = getMainlinePath(tree)
    for (const [ply, tag] of Object.entries(tags)) {
      tree = attachCoaching(tree, mainline[Number(ply)].id, { tag, explanation: 'x' })
    }
    return tree
  }

  it("lists only the chosen side's inaccuracies, mistakes and blunders, in order", () => {
    const tree = treeWithTags({ 0: 'good', 2: 'mistake', 3: 'blunder', 4: 'inaccuracy', 6: 'best' })
    const mainline = getMainlinePath(tree)
    expect(mistakeNodeIds(tree, 'white')).toEqual([mainline[2].id, mainline[4].id])
    expect(mistakeNodeIds(tree, 'black')).toEqual([mainline[3].id])
    expect(mistakeNodeIds(tree, null)).toEqual([mainline[2].id, mainline[3].id, mainline[4].id])
  })

  it('ignores moves that have not been coached yet', () => {
    const tree = treeWithTags({ 2: 'mistake' })
    expect(mistakeNodeIds(tree, 'white')).toHaveLength(1)
  })

  it('steps to the next and previous mistake from anywhere on the mainline', () => {
    const tree = treeWithTags({ 2: 'mistake', 4: 'blunder', 6: 'inaccuracy' })
    const mainline = getMainlinePath(tree)
    const ids = mistakeNodeIds(tree, 'white')
    expect(adjacentMistake(tree, ids, tree.rootId, 1)).toBe(mainline[2].id)
    expect(adjacentMistake(tree, ids, mainline[2].id, 1)).toBe(mainline[4].id)
    expect(adjacentMistake(tree, ids, mainline[3].id, 1)).toBe(mainline[4].id)
    expect(adjacentMistake(tree, ids, mainline[4].id, -1)).toBe(mainline[2].id)
    expect(adjacentMistake(tree, ids, mainline[5].id, -1)).toBe(mainline[4].id)
  })

  it('returns null past either end', () => {
    const tree = treeWithTags({ 2: 'mistake', 4: 'blunder' })
    const mainline = getMainlinePath(tree)
    const ids = mistakeNodeIds(tree, 'white')
    expect(adjacentMistake(tree, ids, mainline[2].id, -1)).toBeNull()
    expect(adjacentMistake(tree, ids, mainline[4].id, 1)).toBeNull()
    expect(adjacentMistake(tree, [], tree.rootId, 1)).toBeNull()
  })

  it('places a variation at the mainline move it branches from', () => {
    const tree = treeWithTags({ 2: 'mistake', 4: 'blunder' })
    const mainline = getMainlinePath(tree)
    const ids = mistakeNodeIds(tree, 'white')
    // A variation played from the position before the mistake (a sibling of mainline[2]).
    const { tree: withVariation, nodeId } = addMove(tree, mainline[1].id, 'Nc3', FEN_AFTER_C5)
    // It branches from the position just before the first mistake, so that mistake is next.
    expect(adjacentMistake(withVariation, ids, nodeId, -1)).toBeNull()
    expect(adjacentMistake(withVariation, ids, nodeId, 1)).toBe(mainline[2].id)
    // Branching off the mistake itself (a child of mainline[2]) — previous returns to it.
    const { tree: t2, nodeId: child } = addMove(tree, mainline[2].id, 'Nc6', FEN_AFTER_C5)
    expect(adjacentMistake(t2, ids, child, -1)).toBe(mainline[2].id)
  })

  it('reports where the current move sits among the mistakes', () => {
    const ids = ['a', 'b', 'c']
    expect(mistakePosition(ids, 'b')).toBe(2)
    expect(mistakePosition(ids, 'zzz')).toBeNull()
  })
})
