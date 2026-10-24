import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Board, elbowArrowPoints, squareAtPoint } from './Board'

// react-chessboard renders a large internal SVG/DOM tree that isn't worth
// asserting against directly; mock it down to a prop recorder so this test
// stays about what Board passes through, not react-chessboard's internals.
vi.mock('react-chessboard', () => ({
  Chessboard: (props: Record<string, unknown>) => {
    mockChessboardProps = props
    return null
  },
}))

let mockChessboardProps: Record<string, unknown> = {}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('Board', () => {
  it('passes no square styles when highlightSquare is unset', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} />)
    expect(mockChessboardProps.customSquareStyles).toBeUndefined()
  })

  it('highlights the given square via customSquareStyles', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} highlightSquare="e2" />)
    expect(mockChessboardProps.customSquareStyles).toMatchObject({
      e2: expect.any(Object),
    })
  })

  it('highlights the checkmate square via customSquareStyles', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} checkmateSquare="e8" />)
    expect(mockChessboardProps.customSquareStyles).toMatchObject({
      e8: expect.any(Object),
    })
  })

  it('highlights both squares distinctly when highlightSquare and checkmateSquare are both set', () => {
    render(
      <Board
        fen={START_FEN}
        interactive
        onMoveAttempt={() => false}
        highlightSquare="e2"
        checkmateSquare="e8"
      />
    )
    const styles = mockChessboardProps.customSquareStyles as Record<string, { backgroundColor: string }>
    expect(styles.e2.backgroundColor).not.toBe(styles.e8.backgroundColor)
  })

  it('renders a move-quality badge image at badgeSquare when both badge props are set', () => {
    render(
      <Board fen={START_FEN} interactive onMoveAttempt={() => false} badgeSquare="e4" badgeTag="best" />
    )
    const styles = mockChessboardProps.customSquareStyles as Record<string, { backgroundImage: string }>
    expect(styles.e4.backgroundImage).toContain('best.png')
  })

  it('renders no badge when badgeTag has no known icon (e.g. an untagged move)', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} badgeSquare="e4" />)
    expect(mockChessboardProps.customSquareStyles).toBeUndefined()
  })

  it('merges the badge onto the same square as a highlight rather than dropping one', () => {
    render(
      <Board
        fen={START_FEN}
        interactive
        onMoveAttempt={() => false}
        highlightSquare="e4"
        badgeSquare="e4"
        badgeTag="blunder"
      />
    )
    const styles = mockChessboardProps.customSquareStyles as Record<
      string,
      { backgroundColor: string; backgroundImage: string }
    >
    expect(styles.e4.backgroundColor).toBeDefined()
    expect(styles.e4.backgroundImage).toContain('blunder.png')
  })

  it('colors the badge square by move quality, distinctly per tag', () => {
    const { rerender } = render(
      <Board fen={START_FEN} interactive onMoveAttempt={() => false} badgeSquare="e4" badgeTag="blunder" />
    )
    const blunderStyles = mockChessboardProps.customSquareStyles as Record<string, { backgroundColor: string }>
    const blunderColor = blunderStyles.e4.backgroundColor

    rerender(<Board fen={START_FEN} interactive onMoveAttempt={() => false} badgeSquare="e4" badgeTag="best" />)
    const bestStyles = mockChessboardProps.customSquareStyles as Record<string, { backgroundColor: string }>

    expect(blunderColor).toBeDefined()
    expect(bestStyles.e4.backgroundColor).toBeDefined()
    expect(bestStyles.e4.backgroundColor).not.toBe(blunderColor)
  })

  it('renders the brilliant badge icon and a distinct square color for a brilliant move', () => {
    render(
      <Board fen={START_FEN} interactive onMoveAttempt={() => false} badgeSquare="h7" badgeTag="brilliant" />
    )
    const styles = mockChessboardProps.customSquareStyles as Record<
      string,
      { backgroundColor: string; backgroundImage: string }
    >
    expect(styles.h7.backgroundImage).toContain('brilliant')
    expect(styles.h7.backgroundColor).toBeDefined()
  })

  it('renders the excellent badge icon', () => {
    render(
      <Board fen={START_FEN} interactive onMoveAttempt={() => false} badgeSquare="e4" badgeTag="excellent" />
    )
    const styles = mockChessboardProps.customSquareStyles as Record<string, { backgroundImage: string }>
    expect(styles.e4.backgroundImage).toContain('excellent')
  })

  it('checkmate color still wins over a badge color on the same square', () => {
    render(
      <Board
        fen={START_FEN}
        interactive
        onMoveAttempt={() => false}
        checkmateSquare="e4"
        badgeSquare="e4"
        badgeTag="best"
      />
    )
    const styles = mockChessboardProps.customSquareStyles as Record<
      string,
      { backgroundColor: string; backgroundImage: string }
    >
    expect(styles.e4.backgroundColor).toBe('rgba(196, 46, 46, 0.65)')
    // The badge icon itself should still render alongside the checkmate color.
    expect(styles.e4.backgroundImage).toContain('best.png')
  })

  it('draws no arrow unless one is given', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} />)
    expect(mockChessboardProps.customArrows).toBeUndefined()
  })

  it('draws a straight better-move arrow for moves along a single file or rank', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} arrow={['e2', 'e4']} />)
    expect(mockChessboardProps.customArrows).toEqual([['e2', 'e4']])
    expect(screen.queryByTestId('elbow-arrow')).toBeNull()
  })

  it('draws a 90-degree elbow arrow for knight moves instead of a straight one', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} arrow={['g1', 'f3']} />)
    expect(mockChessboardProps.customArrows).toBeUndefined()
    expect(screen.getByTestId('elbow-arrow')).toBeTruthy()
  })

  it('computes the elbow corner on the longer leg first, flipping with orientation', () => {
    // g1 -> f3: two ranks up, one file left. Long leg (vertical) first.
    expect(elbowArrowPoints('g1', 'f3', 'white')).toEqual({ start: [6.5, 7.5], corner: [6.5, 5.5], end: [5.5, 5.5] })
    expect(elbowArrowPoints('g1', 'f3', 'black')).toEqual({ start: [1.5, 0.5], corner: [1.5, 2.5], end: [2.5, 2.5] })
    expect(elbowArrowPoints('e2', 'e4', 'white')).toBeNull()
    // Bishop/queen diagonals stay straight.
    expect(elbowArrowPoints('c1', 'f4', 'white')).toBeNull()
  })

  it('rings the threatened square without replacing the move-quality tint or badge', () => {
    render(
      <Board
        fen={START_FEN}
        interactive
        onMoveAttempt={() => false}
        badgeSquare="e4"
        badgeTag="mistake"
        threatSquare="e4"
      />
    )
    const styles = mockChessboardProps.customSquareStyles as Record<string, Record<string, string>>
    expect(styles.e4.boxShadow).toContain('inset')
    expect(styles.e4.backgroundImage).toContain('mistake.png')
    expect(styles.e4.backgroundColor).toBeTruthy()
  })

  it('maps pointer positions to squares for both orientations', () => {
    const rect = { left: 0, top: 0, width: 800, height: 800 }
    expect(squareAtPoint(50, 750, rect, 'white')).toBe('a1')
    expect(squareAtPoint(750, 50, rect, 'white')).toBe('h8')
    expect(squareAtPoint(50, 750, rect, 'black')).toBe('h8')
    expect(squareAtPoint(900, 50, rect, 'white')).toBeNull()
  })

  it('draws a user arrow on right-click drag, bent for knight-shaped drags, and clears on left click', () => {
    const { container } = render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} />)
    const wrapper = container.querySelector('.board-wrapper') as HTMLElement
    wrapper.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 800, height: 800, right: 800, bottom: 800 }) as DOMRect
    // g1 (700,750) -> f3 (550,550)
    fireEvent.mouseDown(wrapper, { button: 2, clientX: 650, clientY: 750 })
    fireEvent.mouseUp(wrapper, { button: 2, clientX: 550, clientY: 550 })
    expect(screen.getAllByTestId('user-arrow')).toHaveLength(1)
    // Drawing the same arrow again removes it.
    fireEvent.mouseDown(wrapper, { button: 2, clientX: 650, clientY: 750 })
    fireEvent.mouseUp(wrapper, { button: 2, clientX: 550, clientY: 550 })
    expect(screen.queryAllByTestId('user-arrow')).toHaveLength(0)
    fireEvent.mouseDown(wrapper, { button: 2, clientX: 650, clientY: 750 })
    fireEvent.mouseUp(wrapper, { button: 2, clientX: 550, clientY: 550 })
    fireEvent.mouseDown(wrapper, { button: 0, clientX: 10, clientY: 10 })
    expect(screen.queryAllByTestId('user-arrow')).toHaveLength(0)
  })
})
