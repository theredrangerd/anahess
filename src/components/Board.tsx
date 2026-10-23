// src/components/Board.tsx
import { Chessboard } from 'react-chessboard'
import type { Square } from 'chess.js'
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
  /** The better move for the viewed mistake, drawn as an arrow from → to. */
  arrow?: [string, string]
  /** Square of the piece the opponent's reply takes, ringed in red. */
  threatSquare?: string
}

// Board square colors are constant across light/dark theme — like a physical
// wooden set, the board itself doesn't flip with the page's color scheme.
const LIGHT_SQUARE = '#f3e7d8'
const DARK_SQUARE = '#b9835f'
const HIGHLIGHT_SQUARE = 'rgba(224, 117, 79, 0.55)' // --color-accent, translucent
const ARROW_COLOR = 'rgba(46, 140, 78, 0.85)' // green: the move to play instead
const THREAT_RING = 'inset 0 0 0 4px rgba(196, 46, 46, 0.9)' // red ring: the piece that's about to be taken
const CHECKMATE_SQUARE = 'rgba(196, 46, 46, 0.65)' // distinct red, doesn't collide with the accent-colored highlight

// Chess.com's own move-quality badge icons (used with permission — same
// basis as the move-sound assets in public/sounds/). 'great'/'miss' still
// aren't produced by coachingEngine.ts, so no icon is wired up for them yet.
const BADGE_ICONS: Partial<Record<MoveTag, string>> = {
  brilliant: '/badges/brilliant.png',
  best: '/badges/best.png',
  excellent: '/badges/excellent.png',
  good: '/badges/good.png',
  book: '/badges/book.png',
  inaccuracy: '/badges/inaccuracy.png',
  mistake: '/badges/mistake.png',
  blunder: '/badges/blunder.png',
}

// Chess.com also tints the destination square itself by move quality, not
// just the badge icon — this mirrors that. Translucent so the underlying
// light/dark square pattern still reads through.
const BADGE_SQUARE_COLORS: Partial<Record<MoveTag, string>> = {
  brilliant: 'rgba(27, 175, 166, 0.55)', // teal, matches the brilliant badge
  best: 'rgba(87, 172, 86, 0.55)', // bright green
  excellent: 'rgba(129, 182, 76, 0.5)', // slightly softer green
  good: 'rgba(158, 176, 92, 0.4)', // muted yellow-green
  book: 'rgba(163, 130, 96, 0.5)', // brown
  inaccuracy: 'rgba(230, 181, 62, 0.5)', // amber
  mistake: 'rgba(230, 126, 34, 0.5)', // orange
  blunder: 'rgba(211, 47, 47, 0.55)', // red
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
  arrow,
  threatSquare,
}: BoardProps) {
  const squareStyles: Record<string, Record<string, string | number>> = {}
  if (highlightSquare) {
    squareStyles[highlightSquare] = { ...squareStyles[highlightSquare], backgroundColor: HIGHLIGHT_SQUARE }
  }
  const badgeIcon = badgeTag && BADGE_ICONS[badgeTag]
  const badgeColor = badgeTag && BADGE_SQUARE_COLORS[badgeTag]
  if (badgeSquare && (badgeIcon || badgeColor)) {
    squareStyles[badgeSquare] = {
      ...squareStyles[badgeSquare],
      ...(badgeColor ? { backgroundColor: badgeColor } : {}),
      ...(badgeIcon
        ? {
            backgroundImage: `url(${badgeIcon})`,
            backgroundSize: '42%',
            backgroundPosition: 'top right',
            backgroundRepeat: 'no-repeat',
          }
        : {}),
    }
  }
  // A ring (box-shadow), not a fill, so it sits on top of the move-quality
  // tint and badge when the taken piece is the one that just moved.
  if (threatSquare) {
    squareStyles[threatSquare] = { ...squareStyles[threatSquare], boxShadow: THREAT_RING }
  }
  // Checkmate wins the square's background if it happens to coincide with
  // highlightSquare or badgeSquare — applied last so it always overwrites.
  if (checkmateSquare) {
    squareStyles[checkmateSquare] = { ...squareStyles[checkmateSquare], backgroundColor: CHECKMATE_SQUARE }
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
        customArrows={arrow ? [arrow as [Square, Square]] : undefined}
        customArrowColor={ARROW_COLOR}
      />
    </div>
  )
}
