// src/types.ts
// Shared TypeScript interfaces used across lib/ modules and components.
// Populated incrementally as each module is implemented.

export interface ChesscomGame {
  pgn: string
  url: string
  end_time: number
  time_control: string
  white: { username: string; result: string }
  black: { username: string; result: string }
}

export interface ParsedGame {
  moves: string[]
  fenAtPly: string[]
  metadata: { white: string; black: string; result: string; date: string }
}

export interface EvalResult {
  /** Centipawn evaluation, ALWAYS from White's perspective (positive = White better). */
  evalCp: number
  /** Engine's best move (SAN) for the evaluated position. */
  bestMove: string
  /**
   * Forced-mate distance when present, ALWAYS from White's perspective:
   * positive = White mates in N, negative = Black mates in N.
   */
  mate?: number
}

export type MoveTag = 'book' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export interface CoachedMove {
  ply: number
  tag: MoveTag
  explanation: string
}

export interface GameSummary {
  blunders: number
  mistakes: number
  inaccuracies: number
  summaryText: string
}

export interface AnalysisProgress {
  completed: number
  total: number
}
