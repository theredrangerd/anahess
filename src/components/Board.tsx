// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'

interface BoardProps {
  fen: string
  interactive: boolean
  onMoveAttempt: (from: string, to: string) => boolean
  orientation?: 'white' | 'black'
  /** Square to highlight, e.g. the piece that plays the revealed best move/hint. */
  highlightSquare?: string
}

export function Board({ fen, interactive, onMoveAttempt, orientation = 'white', highlightSquare }: BoardProps) {
  return (
    <div className="board-wrapper">
      <Chessboard
        position={fen}
        arePiecesDraggable={interactive}
        autoPromoteToQueen
        onPieceDrop={(from, to) => onMoveAttempt(from, to)}
        boardOrientation={orientation}
        customSquareStyles={
          highlightSquare ? { [highlightSquare]: { backgroundColor: 'rgba(255, 215, 0, 0.5)' } } : undefined
        }
      />
    </div>
  )
}
