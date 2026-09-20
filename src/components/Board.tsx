// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'
import type { MoveTag } from '../types'

interface BoardProps {
  fen: string
  interactive: boolean
  onMoveAttempt: (from: string, to: string) => boolean
  orientation?: 'white' | 'black'
  /** Square to highlight, e.g. the piece that plays the revealed best move/hint. */
  highlightSquare?: string
  /** The checkmated king's square, if the current position is checkmate — highlighted distinctly so a mate is visually unambiguous. */
  checkmateSquare?: string
  /** Destination square of the currently-viewed move, for the move-quality badge below. */
  badgeSquare?: string
  /** Tag of the currently-viewed move; selects which badge icon renders at badgeSquare. */
  badgeTag?: MoveTag
}

// Board square colors are constant across light/dark theme — like a physical
// wooden set, the board itself doesn't flip with the page's color scheme.
const LIGHT_SQUARE = '#f3e7d8'
const DARK_SQUARE = '#b9835f'
const HIGHLIGHT_SQUARE = 'rgba(224, 117, 79, 0.55)' // --color-accent, translucent
const CHECKMATE_SQUARE = 'rgba(196, 46, 46, 0.65)' // distinct red, doesn't collide with the accent-colored highlight

// Chess.com's own move-quality badge icons (used with permission — same
// basis as the move-sound assets in public/sounds/). 'brilliant'/'great'/
// 'excellent'/'miss' aren't produced by coachingEngine.ts today, so those
// icons aren't wired in even though a couple of unused ones were supplied
// alongside these.
const BADGE_ICONS: Partial<Record<MoveTag, string>> = {
  best: '/badges/best.png',
  good: '/badges/good.png',
  book: '/badges/book.png',
  inaccuracy: '/badges/inaccuracy.png',
  mistake: '/badges/mistake.png',
  blunder: '/badges/blunder.png',
}

export function Board({
  fen,
  interactive,
  onMoveAttempt,
  orientation = 'white',
  highlightSquare,
  checkmateSquare,
  badgeSquare,
  badgeTag,
}: BoardProps) {
  const squareStyles: Record<string, Record<string, string | number>> = {}
  if (highlightSquare) {
    squareStyles[highlightSquare] = { ...squareStyles[highlightSquare], backgroundColor: HIGHLIGHT_SQUARE }
  }
  // Checkmate wins the square's background if it happens to coincide with highlightSquare.
  if (checkmateSquare) {
    squareStyles[checkmateSquare] = { ...squareStyles[checkmateSquare], backgroundColor: CHECKMATE_SQUARE }
  }
  const badgeIcon = badgeTag && BADGE_ICONS[badgeTag]
  if (badgeSquare && badgeIcon) {
    squareStyles[badgeSquare] = {
      ...squareStyles[badgeSquare],
      backgroundImage: `url(${badgeIcon})`,
      backgroundSize: '42%',
      backgroundPosition: 'top right',
      backgroundRepeat: 'no-repeat',
    }
  }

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
