// src/components/MoveList.tsx
import type { CoachedMove } from '../types'

interface MoveListProps {
  moves: string[]
  coachedMoves: CoachedMove[]
  currentPly: number
  onSelectPly: (ply: number) => void
}

const TAG_CLASS: Record<string, string> = {
  blunder: 'tag-blunder',
  mistake: 'tag-mistake',
  inaccuracy: 'tag-inaccuracy',
  good: 'tag-good',
  best: 'tag-best',
  book: 'tag-book',
}

export function MoveList({ moves, coachedMoves, currentPly, onSelectPly }: MoveListProps) {
  return (
    <ol className="move-list">
      {moves.map((san, ply) => {
        const tag = coachedMoves[ply]?.tag
        return (
          <li key={ply}>
            <button
              className={`${ply === currentPly ? 'current' : ''} ${tag ? TAG_CLASS[tag] : ''}`}
              onClick={() => onSelectPly(ply)}
            >
              {ply % 2 === 0 ? `${ply / 2 + 1}. ` : ''}
              {san}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
