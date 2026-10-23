// src/lib/gameParser.ts
import { Chess } from 'chess.js'
import type { ParsedGame } from '../types'

/**
 * Parses a raw PGN into a move list, per-ply FEN snapshots, and metadata.
 * Returns null (rather than throwing) for malformed/unparseable PGNs so
 * callers can skip the game instead of crashing the game list.
 */
export function parseGame(pgn: string): ParsedGame | null {
  const chess = new Chess()

  try {
    chess.loadPgn(pgn)
  } catch {
    return null
  }

  const history = chess.history()
  if (history.length === 0) {
    return null // e.g. aborted game with no moves
  }

  const headers = chess.getHeaders()
  const replay = new Chess()
  const fenAtPly: string[] = []

  for (const san of history) {
    replay.move(san)
    fenAtPly.push(replay.fen())
  }

  return {
    moves: history,
    fenAtPly,
    metadata: {
      white: headers.White ?? 'unknown',
      black: headers.Black ?? 'unknown',
      result: headers.Result ?? '*',
      date: headers.Date ?? 'unknown',
    },
  }
}

// One SAN move (castling or a piece/pawn move), with optional check/mate
// suffix and annotation glyphs like "!?".
const SAN_TOKEN = /^(?:O-O(?:-O)?|[NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](?:=[NBRQ])?)[+#]?[!?]*$/
const RESULT_TOKEN = /^(?:1-0|0-1|1\/2-1\/2|\*)$/

/**
 * Just the move count from a PGN, for the game list. Counts SAN tokens in the
 * movetext instead of replaying the game through chess.js: the list shows a
 * count for every game in the archive (often hundreds), and a full legality
 * replay per game blocked the main thread for most of a second each time the
 * list rendered. Chess.com's PGNs are already validated, so the count is the
 * same. Returns 0 for anything that doesn't look like movetext, same
 * graceful-degradation contract as `parseGame`.
 */
export function pgnMoveCount(pgn: string): number {
  const movetext = pgn
    .replace(/^\s*\[[^\]]*\]\s*$/gm, ' ') // header tags
    .replace(/\{[^}]*\}/g, ' ') // comments, incl. Chess.com's [%clk] stamps
    .replace(/;[^\n]*/g, ' ') // rest-of-line comments
    .replace(/\$\d+/g, ' ') // NAGs
  // Side variations aren't part of the played game; strip innermost first.
  let stripped = movetext
  for (let prev = ''; prev !== stripped; ) {
    prev = stripped
    stripped = stripped.replace(/\([^()]*\)/g, ' ')
  }

  let count = 0
  for (const raw of stripped.split(/\s+/)) {
    // Move numbers can be glued to the move ("1.e4") or stand alone ("1...").
    const token = raw.replace(/^\d+\.+/, '')
    if (!token || RESULT_TOKEN.test(token)) continue
    if (!SAN_TOKEN.test(token)) return 0
    count++
  }
  return count
}
