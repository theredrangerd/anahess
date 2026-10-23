// src/components/CoachingPanel.tsx
import type { GameSummary, MoveCoaching, AnalysisProgress } from '../types'

interface CoachingPanelProps {
  summary: GameSummary | null
  currentMoveTag: MoveCoaching | null
  analysisProgress: AnalysisProgress | null
  engineUnavailable: boolean
}

export function CoachingPanel({
  summary,
  currentMoveTag,
  analysisProgress,
  engineUnavailable,
}: CoachingPanelProps) {
  if (engineUnavailable) {
    return <div className="coaching-panel">Engine analysis unavailable — board replay still works.</div>
  }

  // Moves are coached as soon as they're analyzed (see App.tsx), so the
  // current move's explanation shows even while later moves are pending —
  // progress is a line alongside it rather than a replacement for it.
  const analyzing = analysisProgress !== null && analysisProgress.completed < analysisProgress.total

  return (
    <div className="coaching-panel">
      {analyzing && (
        <p className="analysis-progress">
          Analyzing move {analysisProgress.completed}/{analysisProgress.total}…
        </p>
      )}
      {summary && <p className="summary">{summary.summaryText}</p>}
      {currentMoveTag && currentMoveTag.explanation && (
        <p className="move-explanation">{currentMoveTag.explanation}</p>
      )}
    </div>
  )
}
