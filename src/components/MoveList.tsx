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
  best: 'tag-best',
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
    const node: MoveNode = tree.nodes[nodeId]

    if (node.san !== null) {
      // depth-from-root (root is ply 0) drives "N. " numbering and White/Black turn.
      const ply = getPath(tree, nodeId).length - 1
      const isWhite = ply % 2 === 1
      const moveNumber = Math.ceil(ply / 2)
      const tag = node.coached?.tag

      items.push(
        <li key={nodeId}>
          <button
            className={`${nodeId === currentNodeId ? 'current' : ''} ${tag ? TAG_CLASS[tag] : ''}`}
            onClick={() => onSelectNode(nodeId!)}
          >
            {isWhite ? `${moveNumber}. ` : ''}
            {node.san}
          </button>
        </li>
      )
    }

    const mainChildId = node.childIds.find((id) => tree.nodes[id].isMainline)
    const variationChildIds = node.childIds.filter((id) => id !== mainChildId)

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
