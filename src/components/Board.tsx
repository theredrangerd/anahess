// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'

interface BoardProps {
  fen: string
  interactive: boolean
  onMoveAttempt: (from: string, to: string) => boolean
  orientation?: 'white' | 'black'
}

export function Board({ fen, interactive, onMoveAttempt, orientation = 'white' }: BoardProps) {
  return (
    <div className="board-wrapper">
      <Chessboard
        position={fen}
        arePiecesDraggable={interactive}
        autoPromoteToQueen
        onPieceDrop={(from, to) => onMoveAttempt(from, to)}
        boardOrientation={orientation}
      />
    </div>
  )
}
