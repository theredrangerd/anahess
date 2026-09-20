// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'

interface BoardProps {
  fen: string
  interactive: boolean
  onMoveAttempt: (from: string, to: string) => boolean
  orientation?: 'white' | 'black'
  /** Square to highlight, e.g. the piece that plays the revealed best move/hint. */
  highlightSquare?: string
  /** The checkmated king's square, if the current position is checkmate — highlighted distinctly so a mate is visually unambiguous. */
  checkmateSquare?: string
}

// Board square colors are constant across light/dark theme — like a physical
// wooden set, the board itself doesn't flip with the page's color scheme.
const LIGHT_SQUARE = '#f3e7d8'
const DARK_SQUARE = '#b9835f'
const HIGHLIGHT_SQUARE = 'rgba(224, 117, 79, 0.55)' // --color-accent, translucent
const CHECKMATE_SQUARE = 'rgba(196, 46, 46, 0.65)' // distinct red, doesn't collide with the accent-colored highlight

export function Board({
  fen,
  interactive,
  onMoveAttempt,
  orientation = 'white',
  highlightSquare,
  checkmateSquare,
}: BoardProps) {
  const squareStyles: Record<string, { backgroundColor: string }> = {}
  if (highlightSquare) squareStyles[highlightSquare] = { backgroundColor: HIGHLIGHT_SQUARE }
  // Checkmate wins the square if it happens to coincide with highlightSquare.
  if (checkmateSquare) squareStyles[checkmateSquare] = { backgroundColor: CHECKMATE_SQUARE }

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
        customSquareStyles={Object.keys(squareStyles).length > 0 ? squareStyles : undefined}
      />
    </div>
  )
}
