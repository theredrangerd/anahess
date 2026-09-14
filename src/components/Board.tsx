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

// Board square colors are constant across light/dark theme — like a physical
// wooden set, the board itself doesn't flip with the page's color scheme.
const LIGHT_SQUARE = '#f3e7d8'
const DARK_SQUARE = '#b9835f'
const HIGHLIGHT_SQUARE = 'rgba(224, 117, 79, 0.55)' // --color-accent, translucent

export function Board({ fen, interactive, onMoveAttempt, orientation = 'white', highlightSquare }: BoardProps) {
  return (
    <div className="board-wrapper">
      <Chessboard
        position={fen}
        arePiecesDraggable={interactive}
        autoPromoteToQueen
        onPieceDrop={(from, to) => onMoveAttempt(from, to)}
        boardOrientation={orientation}
        customLightSquareStyle={{ backgroundColor: LIGHT_SQUARE }}
        customDarkSquareStyle={{ backgroundColor: DARK_SQUARE }}
        customSquareStyles={
          highlightSquare ? { [highlightSquare]: { backgroundColor: HIGHLIGHT_SQUARE } } : undefined
        }
      />
    </div>
  )
}
