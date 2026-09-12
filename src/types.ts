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
