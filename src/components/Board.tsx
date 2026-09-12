// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'

interface BoardProps {
  fen: string
  orientation?: 'white' | 'black'
}

export function Board({ fen, orientation = 'white' }: BoardProps) {
  return (
    <div className="board-wrapper">
      <Chessboard position={fen} arePiecesDraggable={false} boardOrientation={orientation} />
    </div>
  )
}
