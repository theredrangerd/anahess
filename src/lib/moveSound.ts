// src/lib/moveSound.ts
// Classifies a move into which Chess.com default-theme sound(s) should
// play for it, and figures out whose move it was so a plain move can use
// the self/opponent variant like chess.com does. Pure and DOM-free so the
// classification logic is unit-testable; actual playback lives in
// soundPlayer.ts.
import type { GameTree } from '../types'
import { getPath } from './gameTree'

export type SoundAsset =
  | 'move-self'
  | 'move-opponent'
  | 'capture'
  | 'castle'
  | 'check'
  | 'promotion'
  | 'game-end'

/**
 * Chess.com plays exactly one sound per move, chosen by priority when a
 * move matches more than one category (e.g. a capture that also gives
 * check plays the check sound) — except checkmate, which combos the check
 * sound with the game-end sound. `isSelf` only affects the plain "move"
 * case; every other category has a single sound regardless of whose move
 * it was, matching the downloaded default theme (one capture.mp3, one
 * castle.mp3, etc.).
 */
export function soundAssetsForSan(san: string, isSelf: boolean): SoundAsset[] {
  if (san.includes('#')) return ['check', 'game-end']
  if (san.includes('+')) return ['check']
  if (san.startsWith('O-O')) return ['castle']
  if (san.includes('=')) return ['promotion']
  if (san.includes('x')) return ['capture']
  return [isSelf ? 'move-self' : 'move-opponent']
}

/**
 * The sound(s) to play for `nodeId` becoming the current node — null for
 * the root (no move led there, so nothing plays) or an unknown node id.
 * `selfColor` is the searched player's color in this game; ply parity
 * (odd ply = White's move) decides whose move it was.
 */
export function soundAssetsForNode(
  tree: GameTree,
  nodeId: string,
  selfColor: 'white' | 'black',
): SoundAsset[] | null {
  const node = tree.nodes[nodeId]
  if (!node || !node.san) return null
  const ply = getPath(tree, nodeId).length - 1
  const moverColor: 'white' | 'black' = ply % 2 === 1 ? 'white' : 'black'
  return soundAssetsForSan(node.san, moverColor === selfColor)
}
