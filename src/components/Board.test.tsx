import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { Board } from './Board'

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

  it('draws the better-move arrow from the first square to the second', () => {
    render(<Board fen={START_FEN} interactive onMoveAttempt={() => false} arrow={['g1', 'f3']} />)
    expect(mockChessboardProps.customArrows).toEqual([['g1', 'f3']])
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
})
