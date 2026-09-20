// src/lib/gameTree.ts
// A tree of played moves: the mainline (the game as actually played) plus
// any variations explored off it. Root represents the starting position.
// All functions are pure — they return a new tree rather than mutating
// the one passed in, so callers (App.tsx) can treat trees as immutable
// React state.
import type { EvalResult, GameTree, MoveCoaching, MoveNode } from '../types'
import { tryMoveSan } from './chessMove'

export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

function nextNodeId(tree: GameTree): string {
  // Nodes are never removed, so the current count is always a fresh id.
  return `n${Object.keys(tree.nodes).length}`
}

/** Builds the initial (all-mainline) tree from a parsed game's flat move/FEN arrays. */
export function createTreeFromMainline(moves: string[], fenAtPly: string[]): GameTree {
  const root: MoveNode = {
    id: 'n0',
    parentId: null,
    san: null,
    fen: STARTING_FEN,
    isMainline: true,
    childIds: [],
  }
  const tree: GameTree = { rootId: root.id, nodes: { [root.id]: root } }

  let parentId = root.id
  moves.forEach((san, i) => {
    const id = `n${i + 1}`
    const node: MoveNode = {
      id,
      parentId,
      san,
      fen: fenAtPly[i],
      isMainline: true,
      childIds: [],
    }
    tree.nodes[id] = node
    tree.nodes[parentId].childIds = [...tree.nodes[parentId].childIds, id]
    parentId = id
  })

  return tree
}

/**
 * Plays `san` from `parentId`. If a child with that SAN already exists
 * (she replayed a line she already explored), it's reused rather than
 * duplicated. Returns a new tree plus the id of the resulting node.
 */
export function addMove(
  tree: GameTree,
  parentId: string,
  san: string,
  fen: string
): { tree: GameTree; nodeId: string } {
  const parent = tree.nodes[parentId]
  const existing = parent.childIds.find((id) => tree.nodes[id].san === san)
  if (existing) {
    return { tree, nodeId: existing }
  }

  const id = nextNodeId(tree)
  const node: MoveNode = { id, parentId, san, fen, isMainline: false, childIds: [] }
  const nextTree: GameTree = {
    rootId: tree.rootId,
    nodes: {
      ...tree.nodes,
      [id]: node,
      [parentId]: { ...parent, childIds: [...parent.childIds, id] },
    },
  }
  return { tree: nextTree, nodeId: id }
}

/** Nodes from the root up to and including `nodeId`, in order. */
export function getPath(tree: GameTree, nodeId: string): MoveNode[] {
  const path: MoveNode[] = []
  let current: string | null = nodeId
  while (current) {
    const node: MoveNode = tree.nodes[current]
    path.unshift(node)
    current = node.parentId
  }
  return path
}

/** The mainline nodes in order, excluding the root (i.e. one per played move). */
export function getMainlinePath(tree: GameTree): MoveNode[] {
  const path: MoveNode[] = []
  let node = tree.nodes[tree.rootId]
  for (;;) {
    const nextId: string | undefined = node.childIds.find((id) => tree.nodes[id].isMainline)
    if (!nextId) break
    node = tree.nodes[nextId]
    path.push(node)
  }
  return path
}

/**
 * The node whose position "best move"/"hint" should be computed from, for
 * `nodeId`. Chess.com-style critique of a move shows what should have been
 * played INSTEAD of it, not a suggested reply to it — so that's the
 * node's PARENT (the position before its move), not the node itself
 * (whose own `eval.bestMove` is advice for the *opponent's* reply). The
 * root has no move leading to it to critique, so it's its own reference —
 * there, "best move" just means the best move to play from here.
 */
export function referenceNodeForReveal(tree: GameTree, nodeId: string): MoveNode {
  const node = tree.nodes[nodeId]
  return node.parentId ? tree.nodes[node.parentId] : node
}

/**
 * The square `nodeId`'s move landed on, for the on-board move-quality badge
 * overlay. `MoveNode` doesn't store this directly, so it's derived by
 * replaying the node's SAN against its parent's FEN (same approach
 * `tryMoveSan` already provides for the best-move/hint highlight). The
 * root has no move leading to it, so it has no destination square.
 */
export function destinationSquareForNode(tree: GameTree, nodeId: string): string | undefined {
  const node = tree.nodes[nodeId]
  if (!node.san || !node.parentId) return undefined
  const parentFen = tree.nodes[node.parentId].fen
  return tryMoveSan(parentFen, node.san)?.to
}

function updateNode(tree: GameTree, nodeId: string, patch: Partial<MoveNode>): GameTree {
  return {
    rootId: tree.rootId,
    nodes: { ...tree.nodes, [nodeId]: { ...tree.nodes[nodeId], ...patch } },
  }
}

export function attachEval(tree: GameTree, nodeId: string, evalResult: EvalResult): GameTree {
  return updateNode(tree, nodeId, { eval: evalResult })
}

export function attachCoaching(tree: GameTree, nodeId: string, coached: MoveCoaching): GameTree {
  return updateNode(tree, nodeId, { coached })
}
