import { describe, it, expect } from 'vitest'
import { isEditableTarget, nextNodeForKey } from './moveNavigation'
import { createTreeFromMainline, addMove, getMainlinePath } from './gameTree'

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
