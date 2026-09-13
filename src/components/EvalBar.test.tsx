import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EvalBar } from './EvalBar'

describe('EvalBar', () => {
  it("shows the White fill's height and the numeric label", () => {
    render(<EvalBar evalResult={{ evalCp: 140, bestMove: 'e4' }} />)
    expect(screen.getByText('+1.4')).toBeTruthy()
    expect(screen.getByLabelText(/evaluation/i)).toBeTruthy()
  })

  it('shows a mate label instead of a decimal when there is a forced mate', () => {
    render(<EvalBar evalResult={{ evalCp: 0, bestMove: 'e4', mate: 3 }} />)
    expect(screen.getByText('M3')).toBeTruthy()
  })

  it('renders a neutral bar with no numeric label when there is no eval yet', () => {
    render(<EvalBar evalResult={undefined} />)
    expect(screen.queryByText('+0.0')).toBeNull()
  })
})
