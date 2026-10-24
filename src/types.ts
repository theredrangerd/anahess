// src/types.ts
// Shared TypeScript interfaces used across lib/ modules and components.
// Populated incrementally as each module is implemented.

export interface ChesscomGame {
  pgn: string
  url: string
  end_time: number
  time_control: string
  white: { username: string; result: string; rating?: number }
  black: { username: string; result: string; rating?: number }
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
   * positive = White mates in N, negative = Black mates in N. 0 means the
   * position is already checkmate — unsigned, so evalCp (±CHECKMATE_CP, see
   * stockfishEngine.ts) says who won.
   */
  mate?: number
  /**
   * The second-best line's eval (White-perspective, same units as evalCp),
   * from the engine's MultiPV 2 output. Undefined when the position had
   * fewer than two real candidate moves, or no multipv-2 line was reported
   * (e.g. the second line only had a mate score). coachingEngine.ts uses
   * the gap between evalCp and this to tell a genuine sacrifice-among-good-
   * options ('brilliant') apart from a move that merely looked flashy but
   * was actually the only real option (forced).
   */
  secondBestEvalCp?: number
  /**
   * The engine's predicted line from this position (UCI moves, first 8
   * plies), and the second-best line's. coachingEngine.ts plays them out to
   * see material that's lost a few moves later (not just on the very next
   * reply), and whether the alternative to a "sacrifice" lost material too.
   */
  pv?: string[]
  secondPv?: string[]
}

export type MoveTag = 'book' | 'brilliant' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export interface CoachedMove extends MoveCoaching {
  ply: number
}

export interface GameSummary {
  blunders: number
  mistakes: number
  inaccuracies: number
  summaryText: string
  accuracy: { white: number; black: number }
}

export interface AnalysisProgress {
  completed: number
  total: number
  /**
   * Which pass of GameView's progressive analysis this counts: the quick
   * shallow one that makes every move browsable, or the full-depth one that
   * then replaces its evals and tags. Absent means a single plain pass.
   */
  phase?: 'preview' | 'deep'
}

/** A named pattern behind a mistake. Stable ids: they're stored with saved games. */
export type MotifId =
  | 'undefended-piece'
  | 'attacked-by-cheaper-piece'
  | 'fork'
  | 'missed-fork'
  | 'back-rank-mate'
  | 'missed-mate'

export interface MoveCoaching {
  tag: MoveTag
  /** One-string version of the feedback; all that games analyzed before the structured fields existed have. */
  explanation: string
  /** What goes wrong (or what the move achieves), in one plain sentence. */
  headline?: string
  /** The engine's move instead (SAN), for inaccuracies, mistakes and blunders. */
  bestMove?: string
  /** Why that move was better, when the engine's line shows it. */
  bestReason?: string
  /** Pawns of advantage the move gave up. Absent for mates and stalemates, where it isn't meaningful. */
  lossPawns?: number
  /** Set when the move allowed a forced mate in this many moves. */
  mateIn?: number
  /** The mating line the move allows (SAN, starting with the opponent's reply), as far as the engine's line shows. */
  mateLine?: string[]
  /** The mating line the engine's better move started (SAN, starting with that move), for a missed mate. */
  bestMateLine?: string[]
  /** The named pattern behind the mistake, when one was confirmed. */
  motif?: MotifId
  /** Square of the piece the opponent's reply takes, for the board's red ring. */
  threatSquare?: string
}

export interface MoveNode {
  id: string
  parentId: string | null
  /** null only for the root node — no move led to the starting position. */
  san: string | null
  /** Position AFTER this node's move (root: the starting position). */
  fen: string
  /** True for nodes on the game's actually-played line. */
  isMainline: boolean
  /** More than one child here means this node is a branch point. */
  childIds: string[]
  /** Set only for mainline nodes, once Stockfish has analyzed the game. */
  eval?: EvalResult
  /** Set only for mainline nodes, once Stockfish has analyzed the game. */
  coached?: MoveCoaching
}

export interface GameTree {
  rootId: string
  nodes: Record<string, MoveNode>
}
