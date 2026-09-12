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

  if (analysisProgress && analysisProgress.completed < analysisProgress.total) {
    return (
      <div className="coaching-panel">
        Analyzing move {analysisProgress.completed}/{analysisProgress.total}…
      </div>
    )
  }

  return (
    <div className="coaching-panel">
      {summary && <p className="summary">{summary.summaryText}</p>}
      {currentMoveTag && currentMoveTag.explanation && (
        <p className="move-explanation">{currentMoveTag.explanation}</p>
      )}
    </div>
  )
}
