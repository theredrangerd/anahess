// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'

interface BoardProps {
  fen: string
}

export function Board({ fen }: BoardProps) {
  return (
    <div className="board-wrapper">
      <Chessboard position={fen} arePiecesDraggable={false} />
    </div>
  )
}
