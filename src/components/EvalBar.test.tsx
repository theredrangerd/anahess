import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EvalBar } from './EvalBar'

const MIDGAME_FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 4'

describe('EvalBar', () => {
  it("shows the White fill's height and the numeric label", () => {
    render(<EvalBar evalResult={{ evalCp: 140, bestMove: 'e4' }} fen={MIDGAME_FEN} />)
    expect(screen.getByText('+1.4')).toBeTruthy()
    expect(screen.getByLabelText(/evaluation/i)).toBeTruthy()
  })

  it('shows a mate label instead of a decimal when there is a forced mate', () => {
    render(<EvalBar evalResult={{ evalCp: 0, bestMove: 'e4', mate: 3 }} fen={MIDGAME_FEN} />)
    expect(screen.getByText('M3')).toBeTruthy()
  })

  it('renders a neutral bar with no numeric label when there is no eval yet', () => {
    render(<EvalBar evalResult={undefined} fen={MIDGAME_FEN} />)
    expect(screen.queryByText('+0.0')).toBeNull()
  })

  it('shows "1-0" when White delivered checkmate, regardless of the ambiguous mate-0 eval', () => {
    // Position after 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7# (Scholar's mate).
    const fenAfterScholarsMate = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
    render(<EvalBar evalResult={{ evalCp: -0, bestMove: '', mate: -0 }} fen={fenAfterScholarsMate} />)
    expect(screen.getByText('1-0')).toBeTruthy()
  })
})
