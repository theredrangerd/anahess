// src/components/MoveList.tsx
import type { ReactElement } from 'react'
import type { GameTree, MoveNode } from '../types'
import { getPath } from '../lib/gameTree'

interface MoveListProps {
  tree: GameTree
  currentNodeId: string
  onSelectNode: (nodeId: string) => void
}

const TAG_CLASS: Record<string, string> = {
  blunder: 'tag-blunder',
  mistake: 'tag-mistake',
  inaccuracy: 'tag-inaccuracy',
  good: 'tag-good',
  excellent: 'tag-excellent',
  best: 'tag-best',
  brilliant: 'tag-brilliant',
  book: 'tag-book',
}

function renderLine(
  tree: GameTree,
  startNodeId: string,
  currentNodeId: string,
  onSelectNode: (nodeId: string) => void
): ReactElement[] {
  const items: ReactElement[] = []
  let nodeId: string | undefined = startNodeId

  while (nodeId) {
    // `nodeId` is one shared binding mutated across loop iterations (it's
    // reassigned below to descend the line), so an onClick closing over it
    // directly would see whatever it's mutated to by click time — the
    // final, post-loop value, the same for every button. Capture a
    // per-iteration constant instead.
    const currentIterationNodeId = nodeId
    const node: MoveNode = tree.nodes[currentIterationNodeId]

    if (node.san !== null) {
      // depth-from-root (root is ply 0) drives "N. " numbering and White/Black turn.
      const ply = getPath(tree, currentIterationNodeId).length - 1
      const isWhite = ply % 2 === 1
      const moveNumber = Math.ceil(ply / 2)
      const tag = node.coached?.tag

      items.push(
        <li key={currentIterationNodeId}>
          <button
            className={`${currentIterationNodeId === currentNodeId ? 'current' : ''} ${tag ? TAG_CLASS[tag] : ''}`}
            onClick={() => onSelectNode(currentIterationNodeId)}
          >
            {isWhite ? `${moveNumber}. ` : ''}
            {node.san}
          </button>
        </li>
      )
    }

    // A node's first-ever child is "this line continuing" (whether that
    // line is the actual mainline or a variation being explored); any
    // later sibling is a real branch off it. Using `isMainline` here
    // instead would misfire inside a variation, where every node is
    // `isMainline: false` — see moveNavigation.ts's `lastDescendant`,
    // which already relies on this same childIds[0] convention.
    const [mainChildId, ...variationChildIds] = node.childIds

    for (const variationRootId of variationChildIds) {
      items.push(
        <li key={`variation-${variationRootId}`} className="variation">
          <ol className="move-list variation-line">
            {renderLine(tree, variationRootId, currentNodeId, onSelectNode)}
          </ol>
        </li>
      )
    }

    nodeId = mainChildId
  }

  return items
}

export function MoveList({ tree, currentNodeId, onSelectNode }: MoveListProps) {
  return <ol className="move-list">{renderLine(tree, tree.rootId, currentNodeId, onSelectNode)}</ol>
}
