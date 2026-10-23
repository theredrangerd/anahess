import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CoachingPanel } from './CoachingPanel'

describe('CoachingPanel', () => {
  it("shows the current move's explanation alongside progress while analysis is still running", () => {
    render(
      <CoachingPanel
        summary={null}
        currentMoveTag={{ tag: 'mistake', explanation: 'Bxf7+: That move loses a meaningful advantage.' }}
        analysisProgress={{ completed: 12, total: 32 }}
        engineUnavailable={false}
      />
    )
    expect(screen.getByText(/analyzing move 12\/32/i)).toBeTruthy()
    expect(screen.getByText(/loses a meaningful advantage/)).toBeTruthy()
  })

  it('hides the progress line once analysis is complete', () => {
    render(
      <CoachingPanel
        summary={{ blunders: 0, mistakes: 0, inaccuracies: 0, summaryText: 'Clean game', accuracy: { white: 90, black: 85 } }}
        currentMoveTag={null}
        analysisProgress={{ completed: 32, total: 32 }}
        engineUnavailable={false}
      />
    )
    expect(screen.queryByText(/analyzing/i)).toBeNull()
    expect(screen.getByText('Clean game')).toBeTruthy()
  })
})
