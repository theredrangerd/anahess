// src/components/CoachingPanel.tsx
import { useState, type ReactNode } from 'react'
import { speak } from '../lib/voice'
import type { GameSummary, MoveCoaching, AnalysisProgress, MoveTag, MotifId } from '../types'

interface CoachingPanelProps {
  summary: GameSummary | null
  currentMoveTag: MoveCoaching | null
  /** The viewed move, for the card's title ("12… Bxf7+"). Null at the start position. */
  san?: string | null
  ply?: number | null
  /** The player's color — decides whether "your" means the mover or their opponent. */
  viewerColor?: 'white' | 'black'
  analysisProgress: AnalysisProgress | null
  engineUnavailable: boolean
  /** The eval graph, drawn big for the opening read of the game and as a slim strip once a move is selected. */
  renderGraph?: (variant: 'large' | 'strip') => ReactNode
  /** Jump-between-mistakes controls; hidden when the player has none to review. */
  mistakes?: {
    total: number
    /** 1-based place of the viewed move among them, or null when it isn't one. */
    position: number | null
    onPrev?: () => void
    onNext?: () => void
  }
  /** Plays the engine's better move on the board as a new line. */
  onPlayBest?: () => void
  playBestBusy?: boolean
}

const TAG_LABEL: Record<MoveTag, string> = {
  brilliant: 'Brilliant',
  best: 'Best move',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book move',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}

const MOTIF_LABEL: Record<MotifId, string> = {
  'undefended-piece': 'Undefended piece',
  'attacked-by-cheaper-piece': 'Attacked by a cheaper piece',
  fork: 'Allowed a fork',
  'missed-fork': 'Missed a fork',
  'back-rank-mate': 'Back-rank weakness',
  'missed-mate': 'Missed checkmate',
}

/** "12. Nf3" for White's moves, "12… Nf6" for Black's. */
function moveTitle(san: string, ply: number | null | undefined): string {
  if (ply === null || ply === undefined) return san
  const number = Math.floor(ply / 2) + 1
  return ply % 2 === 0 ? `${number}. ${san}` : `${number}… ${san}`
}

function formatLoss(coaching: MoveCoaching): string | null {
  if (coaching.mateIn !== undefined) return `Mate in ${coaching.mateIn}`
  if (coaching.lossPawns === undefined) return null
  return `−${coaching.lossPawns.toFixed(1)}`
}

/** "4. Qh5 Nf6 5. Qxf7#" — SAN moves numbered from the ply the first one is played on. */
function numberedLine(sans: string[], startPly: number): string {
  return sans
    .map((san, i) => {
      const ply = startPly + i
      if (ply % 2 === 0) return `${Math.floor(ply / 2) + 1}. ${san}`
      return i === 0 ? `${Math.floor(ply / 2) + 1}… ${san}` : san
    })
    .join(' ')
}

/** A "show the mate" toggle that reveals the engine's mating moves. */
function MateSequence({ label, sans, startPly }: { label: string; sans: string[]; startPly: number }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mate-sequence">
      <button type="button" className="mate-sequence-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide' : 'Show'} {label} {open ? '▴' : '▾'}
      </button>
      {open && <p className="mate-sequence-moves">{numberedLine(sans, startPly)}</p>}
    </div>
  )
}

function MoveCard({
  coaching,
  san,
  ply,
  viewerColor,
  onPlayBest,
  playBestBusy,
}: {
  coaching: MoveCoaching
  san?: string | null
  ply?: number | null
  viewerColor?: 'white' | 'black'
  onPlayBest?: () => void
  playBestBusy?: boolean
}) {
  const { tag } = coaching
  const loss = formatLoss(coaching)
  // Games analyzed before the structured fields existed only have the
  // one-string explanation; show that as the body instead.
  // Coaching text is written from the mover's side; say "their" rather than
  // "your" when the move being viewed was the opponent's.
  const viewerMadeTheMove =
    ply === null || ply === undefined || !viewerColor ? true : (ply % 2 === 0) === (viewerColor === 'white')
  const body = coaching.headline ? speak(coaching.headline, viewerMadeTheMove) : coaching.explanation
  return (
    <section className={`move-card move-card-${tag}`} aria-label="Move feedback">
      <header className="move-card-header">
        <img className="move-card-badge" src={`/badges/${tag}.png`} alt="" width="28" height="28" />
        <div className="move-card-title">
          {san && <span className="move-card-move">{moveTitle(san, ply)}</span>}
          <span className="move-card-tag">{TAG_LABEL[tag]}</span>
        </div>
        {loss && <span className="move-card-loss">{loss}</span>}
      </header>
      {tag === 'book' ? (
        <p className="move-card-body">A standard opening move.</p>
      ) : (
        body && <p className="move-card-body move-explanation">{body}</p>
      )}
      {coaching.mateLine && ply !== null && ply !== undefined && (
        <MateSequence key={`m${ply}`} label="the mate" sans={coaching.mateLine} startPly={ply + 1} />
      )}
      {coaching.motif && <p className="move-card-motif">{MOTIF_LABEL[coaching.motif]}</p>}
      {coaching.bestMove && (
        <div className="move-card-better">
          <div className="move-card-better-text">
            <p className="move-card-better-move">
              Better was <strong>{coaching.bestMove}</strong>
            </p>
            {coaching.bestReason && (
              <p className="move-card-better-reason">{speak(coaching.bestReason, viewerMadeTheMove)}</p>
            )}
            {coaching.bestMateLine && ply !== null && ply !== undefined && (
              <MateSequence key={`b${ply}`} label="the mating line" sans={coaching.bestMateLine} startPly={ply} />
            )}
          </div>
          {onPlayBest && (
            <button type="button" className="move-card-play" onClick={onPlayBest} disabled={playBestBusy}>
              Play it
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function CoachingPanel({
  summary,
  currentMoveTag,
  san,
  ply,
  viewerColor,
  analysisProgress,
  engineUnavailable,
  renderGraph,
  mistakes,
  onPlayBest,
  playBestBusy,
}: CoachingPanelProps) {
  if (engineUnavailable) {
    return <div className="coaching-panel">Engine analysis unavailable — board replay still works.</div>
  }

  // Moves are coached as soon as they're analyzed (see App.tsx), so the
  // current move's card shows even while later moves are pending —
  // progress is a line alongside it rather than a replacement for it.
  const analyzing = analysisProgress !== null && analysisProgress.completed < analysisProgress.total

  return (
    <div className="coaching-panel">
      {analyzing && (
        <p className="analysis-progress">
          {/* The deep pass revisits moves that already show a tag, so it
              says it's refining them rather than starting over. */}
          {analysisProgress.phase === 'deep' ? 'Analyzing deeper: move ' : 'Analyzing move '}
          {analysisProgress.completed}/{analysisProgress.total}…
        </p>
      )}
      {/* How the game went is the opening read, shown before any move is
          selected. Once she steps into the game the move's card takes over,
          and the graph shrinks to a strip that just says where she is. */}
      {summary && !currentMoveTag && <p className="summary">{summary.summaryText}</p>}
      {renderGraph?.(currentMoveTag ? 'strip' : 'large')}
      {currentMoveTag ? (
        <MoveCard coaching={currentMoveTag} san={san} ply={ply} viewerColor={viewerColor} onPlayBest={onPlayBest} playBestBusy={playBestBusy} />
      ) : (
        <p className="coaching-empty">Step through the game to see feedback on each move.</p>
      )}
      {mistakes && mistakes.total > 0 && (
        <nav className="mistake-nav" aria-label="Review mistakes">
          <button type="button" onClick={mistakes.onPrev} disabled={!mistakes.onPrev}>
            ‹ Previous mistake
          </button>
          <span className="mistake-nav-count">
            {mistakes.position ? `${mistakes.position} of ${mistakes.total}` : `${mistakes.total} to review`}
          </span>
          <button type="button" onClick={mistakes.onNext} disabled={!mistakes.onNext}>
            Next mistake ›
          </button>
        </nav>
      )}
    </div>
  )
}
