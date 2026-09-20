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
})
