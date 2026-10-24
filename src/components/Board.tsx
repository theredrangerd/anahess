// src/components/Board.tsx
import { useEffect, useRef, useState } from 'react'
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
const USER_ARROW_COLOR = 'rgba(235, 120, 40, 0.85)' // orange: arrows the user draws with right-click drag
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

/**
 * Corner path for a knight-shaped arrow (null for any other shape, which is
 * drawn straight): leg one runs along the two-square axis, then a 90° turn
 * into the one-square leg. Coordinates are in square units on an 8×8 grid,
 * measured from the top-left of the rendered board.
 */
export function elbowArrowPoints(
  from: string,
  to: string,
  orientation: 'white' | 'black',
): { start: [number, number]; corner: [number, number]; end: [number, number] } | null {
  const centre = (sq: string): [number, number] => {
    const file = sq.charCodeAt(0) - 97
    const rank = Number(sq[1]) - 1
    return orientation === 'white' ? [file + 0.5, 7 - rank + 0.5] : [7 - file + 0.5, rank + 0.5]
  }
  const start = centre(from)
  const end = centre(to)
  const dx = Math.abs(end[0] - start[0])
  const dy = Math.abs(end[1] - start[1])
  if (!((dx === 1 && dy === 2) || (dx === 2 && dy === 1))) return null
  const corner: [number, number] = dx >= dy ? [end[0], start[1]] : [start[0], end[1]]
  return { start, corner, end }
}

function BoardArrow({
  from,
  to,
  orientation,
  color,
  testId,
}: {
  from: string
  to: string
  orientation: 'white' | 'black'
  color: string
  testId: string
}) {
  const pts = elbowArrowPoints(from, to, orientation)
  let start: [number, number], corner: [number, number], end: [number, number]
  if (pts) {
    ;({ start, corner, end } = pts)
  } else {
    // Straight along a file or rank: no turn, so the "corner" is the start.
    const centre = (sq: string): [number, number] => {
      const file = sq.charCodeAt(0) - 97
      const rank = Number(sq[1]) - 1
      return orientation === 'white' ? [file + 0.5, 7 - rank + 0.5] : [7 - file + 0.5, rank + 0.5]
    }
    start = corner = centre(from)
    end = centre(to)
  }
  const head = 0.42
  const half = 0.3
  // Stop the shaft at the base of the head so the stroke doesn't poke through the tip.
  const len = Math.hypot(end[0] - corner[0], end[1] - corner[1])
  const ux = (end[0] - corner[0]) / len
  const uy = (end[1] - corner[1]) / len
  const base: [number, number] = [end[0] - ux * head, end[1] - uy * head]
  const headPts = [
    end,
    [base[0] - uy * half, base[1] + ux * half],
    [base[0] + uy * half, base[1] - ux * half],
  ]
    .map((p) => p.join(','))
    .join(' ')
  return (
    <svg className="board-elbow-arrow" viewBox="0 0 8 8" aria-hidden="true" data-testid={testId}>
      <polyline
        points={`${start.join(',')} ${corner.join(',')} ${base.join(',')}`}
        fill="none"
        stroke={color}
        strokeWidth={0.2}
        strokeLinejoin="miter"
      />
      <polygon points={headPts} fill={color} />
    </svg>
  )
}

/** Square under a pointer position inside the board's bounding rect, or null if outside. */
export function squareAtPoint(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
  orientation: 'white' | 'black',
): string | null {
  const col = Math.floor(((x - rect.left) / rect.width) * 8)
  const row = Math.floor(((y - rect.top) / rect.height) * 8)
  if (col < 0 || col > 7 || row < 0 || row > 7) return null
  const file = orientation === 'white' ? col : 7 - col
  const rank = orientation === 'white' ? 7 - row : row
  return `${String.fromCharCode(97 + file)}${rank + 1}`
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

  const [userArrows, setUserArrows] = useState<[string, string][]>([])
  const wrapperRef = useRef<HTMLDivElement>(null)
  const dragFrom = useRef<string | null>(null)

  // Drawn arrows belong to the position they were drawn on.
  useEffect(() => {
    setUserArrows([])
  }, [fen, orientation])

  const squareFromEvent = (e: { clientX: number; clientY: number }) => {
    const rect = wrapperRef.current?.getBoundingClientRect()
    return rect ? squareAtPoint(e.clientX, e.clientY, rect, orientation) : null
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 2) {
      // Capture phase: keep right-button events from the library, which would
      // otherwise commit its own straight arrow on mouse-up even with
      // areArrowsAllowed off (that prop only hides its live drag preview).
      e.stopPropagation()
      dragFrom.current = squareFromEvent(e)
    } else if (e.button === 0) {
      setUserArrows([]) // a left click clears drawn arrows, like the library's own behaviour
    }
  }

  const handleMouseUp = (e: React.MouseEvent) => {
    if (e.button !== 2) return
    e.stopPropagation()
    const from = dragFrom.current
    dragFrom.current = null
    const to = squareFromEvent(e)
    if (!from || !to || from === to) return
    setUserArrows((prev) =>
      prev.some(([f, t]) => f === from && t === to)
        ? prev.filter(([f, t]) => !(f === from && t === to))
        : [...prev, [from, to]],
    )
  }

  const isElbow = !!arrow && elbowArrowPoints(arrow[0], arrow[1], orientation) !== null

  return (
    <div
      className="board-wrapper"
      ref={wrapperRef}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDownCapture={handleMouseDown}
      onMouseUpCapture={handleMouseUp}
    >
      <Chessboard
        position={fen}
        arePiecesDraggable={interactive}
        autoPromoteToQueen
        areArrowsAllowed={false}
        onPieceDrop={(from, to) => onMoveAttempt(from, to)}
        boardOrientation={orientation}
        customLightSquareStyle={{ backgroundColor: LIGHT_SQUARE }}
        customDarkSquareStyle={{ backgroundColor: DARK_SQUARE }}
        customSquareStyles={Object.keys(squareStyles).length > 0 ? squareStyles : undefined}
        customArrows={arrow && !isElbow ? [arrow as [Square, Square]] : undefined}
        customArrowColor={ARROW_COLOR}
      />
      {userArrows.map(([f, t]) => (
        <BoardArrow
          key={`${f}${t}`}
          from={f}
          to={t}
          orientation={orientation}
          color={USER_ARROW_COLOR}
          testId="user-arrow"
        />
      ))}
      {arrow && isElbow && <BoardArrow from={arrow[0]} to={arrow[1]} orientation={orientation} color={ARROW_COLOR} testId="elbow-arrow" />}
    </div>
  )
}
