// src/lib/moveSound.test.ts
import { describe, expect, it } from 'vitest'
import { soundAssetsForSan, soundAssetsForNode } from './moveSound'
import { createTreeFromMainline } from './gameTree'

describe('soundAssetsForSan', () => {
  it('plays move-self for a plain move by the searched player', () => {
    expect(soundAssetsForSan('e4', true)).toEqual(['move-self'])
  })

  it('plays move-opponent for a plain move by the other player', () => {
    expect(soundAssetsForSan('e5', false)).toEqual(['move-opponent'])
  })

  it('plays capture regardless of whose move it was', () => {
    expect(soundAssetsForSan('Nxe5', true)).toEqual(['capture'])
    expect(soundAssetsForSan('Nxe5', false)).toEqual(['capture'])
  })

  it('plays castle for both kingside and queenside castling', () => {
    expect(soundAssetsForSan('O-O', true)).toEqual(['castle'])
    expect(soundAssetsForSan('O-O-O', true)).toEqual(['castle'])
  })

  it('plays promotion for a promoting move', () => {
    expect(soundAssetsForSan('e8=Q', true)).toEqual(['promotion'])
  })

  it('plays check ahead of capture/promotion when a move does both', () => {
    expect(soundAssetsForSan('Qxe7+', true)).toEqual(['check'])
    expect(soundAssetsForSan('e8=Q+', true)).toEqual(['check'])
  })

  it('combos check with game-end for checkmate, ahead of every other category', () => {
    expect(soundAssetsForSan('Qxh7#', true)).toEqual(['check', 'game-end'])
    expect(soundAssetsForSan('O-O#', true)).toEqual(['check', 'game-end'])
  })
})

describe('soundAssetsForNode', () => {
  const tree = createTreeFromMainline(
    ['e4', 'e5', 'Nf3'],
    [
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2',
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKBNR b KQkq - 1 2',
    ],
  )

  it('returns null for the root node (no move led there)', () => {
    expect(soundAssetsForNode(tree, tree.rootId, 'white')).toBeNull()
  })

  it('returns null for an unknown node id', () => {
    expect(soundAssetsForNode(tree, 'does-not-exist', 'white')).toBeNull()
  })

  it("uses move-self for White's move when the searched player is White", () => {
    expect(soundAssetsForNode(tree, 'n1', 'white')).toEqual(['move-self'])
  })

  it("uses move-opponent for Black's move when the searched player is White", () => {
    expect(soundAssetsForNode(tree, 'n2', 'white')).toEqual(['move-opponent'])
  })

  it("flips to move-opponent for White's move when the searched player is Black", () => {
    expect(soundAssetsForNode(tree, 'n1', 'black')).toEqual(['move-opponent'])
  })
})
