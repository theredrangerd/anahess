import { describe, it, expect } from 'vitest'
import { Chess } from 'chess.js'
import { moveFacts } from './moveFacts'
import { coachMove } from './coachingEngine'
import { speak } from './voice'

// White queen d1 and black queen d5 face each other on the d-file; the d5
// queen is undefended, and White to move can take it.
const QUEENS_FEN = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1'
// White knight e4 is attacked by Black's d5 pawn.
const KNIGHT_FEN = '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1'

// Black knight d4, queen d8 and rook f8 for the fork tests; White king g1.
const FORK_ALLOWED_FEN = '6k1/8/8/8/3n4/8/P2Q4/6K1 w - - 0 1'
const FORK_MISSED_FEN = '3q1r2/7k/8/8/3N4/8/8/6K1 w - - 0 1'

describe('moveFacts', () => {
  it('names the piece the opponent takes after a bad move', () => {
    const facts = moveFacts({
      san: 'Ke2',
      color: 'w',
      fenBefore: QUEENS_FEN,
      bestMove: 'Qxd5+',
      bestLine: ['d1d5', 'e8e7'],
      replyLine: ['d5d1'],
      isBadMove: true,
    })
    expect(speak(facts.headline!, true)).toBe('Qxd1+ takes your queen on d1.')
    expect(facts.bestReason).toBe('Qxd5+ wins a queen.')
    expect(facts.threatSquare).toBe('d1')
  })

  it('says when the better move gets the attacked piece out of danger', () => {
    const facts = moveFacts({
      san: 'Kd2',
      color: 'w',
      fenBefore: KNIGHT_FEN,
      bestMove: 'Nc3',
      bestLine: ['e4c3', 'e8e7'],
      replyLine: ['d5e4'],
      isBadMove: true,
    })
    expect(speak(facts.headline!, true)).toBe('dxe4 takes your knight on e4, since a pawn was attacking it.')
    expect(facts.motif).toBe('attacked-by-cheaper-piece')
    expect(speak(facts.bestReason!, true)).toBe('Nc3 moves your knight out of danger.')
  })

  it('does not call an even trade a loss', () => {
    // Nxd5 pawn-for-pawn style: knight takes pawn, pawn takes knight is a loss, but
    // here Black simply recaptures a piece of equal value.
    const facts = moveFacts({
      san: 'Qxd5+',
      color: 'w',
      fenBefore: QUEENS_FEN,
      bestMove: 'Qxd5+',
      bestLine: ['d1d5', 'e8e7'],
      replyLine: ['e8e7'],
      isBadMove: true,
    })
    expect(facts.headline).toBeUndefined()
  })

  it('says what the engine pick wins when the player found it', () => {
    const facts = moveFacts({
      san: 'Qxd5+',
      color: 'w',
      fenBefore: QUEENS_FEN,
      bestMove: 'Qxd5+',
      bestLine: ['d1d5', 'e8e7'],
      replyLine: ['e8e7'],
      isBadMove: false,
    })
    expect(facts.headline).toBe('Qxd5+ takes a queen.')
  })

  it('reports a missed checkmate', () => {
    // Back-rank mate: Re8#.
    const fen = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1'
    const facts = moveFacts({
      san: 'h3',
      color: 'w',
      fenBefore: fen,
      bestMove: 'Re8#',
      bestLine: ['e1e8'],
      replyLine: [],
      isBadMove: true,
    })
    expect(facts.bestReason).toBe('Re8# was a back-rank checkmate.')
    expect(facts.motif).toBe('missed-mate')
  })

  it('flags a piece that had no protection', () => {
    // The d1 queen was guarded by the king on e1; Kf1 walks away from it.
    const facts = moveFacts({
      san: 'Kf1',
      color: 'w',
      fenBefore: QUEENS_FEN,
      bestMove: 'Qxd5+',
      bestLine: ['d1d5', 'e8e7'],
      replyLine: ['d5d1'],
      isBadMove: true,
    })
    expect(speak(facts.headline!, true)).toBe('Qxd1+ takes your queen on d1, which had no protection.')
    expect(facts.motif).toBe('undefended-piece')
  })

  it('does not call a protected piece undefended', () => {
    const facts = moveFacts({
      san: 'Ke2',
      color: 'w',
      fenBefore: QUEENS_FEN,
      bestMove: 'Qxd5+',
      bestLine: ['d1d5', 'e8e7'],
      replyLine: ['d5d1'],
      isBadMove: true,
    })
    expect(facts.motif).toBeUndefined()
  })

  it('names a fork the move allows', () => {
    // Black's knight on d4 jumps to f3 with check, hitting the king and the d2 queen.
    const facts = moveFacts({
      san: 'a3',
      color: 'w',
      fenBefore: FORK_ALLOWED_FEN,
      bestMove: 'Qe3',
      bestLine: ['d2e3'],
      replyLine: ['d4f3', 'g1g2', 'f3d2'],
      isBadMove: true,
    })
    expect(speak(facts.headline!, true)).toBe('Nf3+ forks your king on g1 and your queen on d2.')
    expect(facts.motif).toBe('fork')
  })

  it('names the fork the better move would have played', () => {
    const facts = moveFacts({
      san: 'Kg2',
      color: 'w',
      fenBefore: FORK_MISSED_FEN,
      bestMove: 'Ne6',
      bestLine: ['d4e6', 'd8e7', 'e6f8', 'e7f8'],
      replyLine: [],
      isBadMove: true,
    })
    expect(facts.bestReason).toBe('Ne6 forks the queen on d8 and the rook on f8.')
    expect(facts.motif).toBe('missed-fork')
  })

  it('names a fork the player found', () => {
    const facts = moveFacts({
      san: 'Ne6',
      color: 'w',
      fenBefore: FORK_MISSED_FEN,
      bestMove: 'Ne6',
      bestLine: ['d4e6', 'd8e7', 'e6f8', 'e7f8'],
      replyLine: [],
      isBadMove: false,
    })
    expect(facts.headline).toBe('Ne6 forks the queen on d8 and the rook on f8.')
  })

  it('does not call a lone attack a fork', () => {
    // Nc6 attacks only the queen on d8 — one target is just an attack.
    const fen = '3q3k/8/8/8/3N4/8/8/6K1 w - - 0 1'
    const facts = moveFacts({
      san: 'Kg2',
      color: 'w',
      fenBefore: fen,
      bestMove: 'Nc6',
      bestLine: ['d4c6', 'd8d1', 'c6e7'],
      replyLine: [],
      isBadMove: true,
    })
    expect(facts.bestReason ?? '').not.toContain('forks')
  })

  it('names a back-rank mate the move allows', () => {
    // White has no luft: Black's Rd1# mates a king boxed in by its own f2/g2/h2 pawns.
    const facts = moveFacts({
      san: 'a3',
      color: 'w',
      fenBefore: '3r2k1/5ppp/8/8/8/8/P4PPP/6K1 w - - 0 1',
      bestMove: 'h3',
      bestLine: ['h2h3'],
      replyLine: ['d8d1'],
      isBadMove: true,
    })
    expect(facts.backRankMate).toBe(true)
    expect(facts.motif).toBe('back-rank-mate')
  })

  it('does not call a mate a back-rank mate when the king had a flight square', () => {
    // Same idea, but the king has h2 to run to, so Rd1+ is only a check — no mate in the line.
    const facts = moveFacts({
      san: 'a3',
      color: 'w',
      fenBefore: '3r2k1/5ppp/8/8/8/8/P4PP1/6K1 w - - 0 1',
      bestMove: 'h3',
      bestLine: ['g2g3'],
      replyLine: ['d8d1'],
      isBadMove: true,
    })
    expect(facts.backRankMate).toBeUndefined()
  })

  it("does not name a piece on a square it only reaches during the line", () => {
    // Black's knight sits on g4. The engine line is Kg2 Nxh2 Kxh2 — the knight is only
    // on h2 for the last move, so "your knight on h2" would mean nothing on the board.
    const facts = moveFacts({
      san: 'Bd7',
      color: 'b',
      fenBefore: '6k1/8/8/1b6/6n1/8/7P/6K1 b - - 0 1',
      bestMove: 'Kf7',
      bestLine: ['g8f7'],
      replyLine: ['g1g2', 'g4h2', 'g2h2'],
      isBadMove: true,
    })
    expect(speak(facts.headline!, true)).toBe('The likely continuation is Kg2 Nxh2 Kxh2, which leaves your opponent ahead.')
    // The knight isn't on h2 yet, so there's no square to ring.
    expect(facts.threatSquare).toBeUndefined()
    expect(facts.headline).not.toMatch(/knight on h2/)
  })

  it('still names the piece when it really is on that square', () => {
    // Black's knight is stuck on a1 the whole time; the rook gets to it two moves later.
    const facts = moveFacts({
      san: 'Bd7',
      color: 'b',
      fenBefore: '6k1/8/8/1b6/8/3R4/8/n5K1 b - - 0 1',
      bestMove: 'Kf7',
      bestLine: ['g8f7'],
      replyLine: ['d3a3', 'g8f7', 'a3a1'],
      isBadMove: true,
    })
    expect(speak(facts.headline!, true)).toBe('Your opponent can take your knight on a1 a couple of moves later (Rxa1).')
    expect(speak(facts.headline!, false)).toBe('You can take their knight on a1 a couple of moves later (Rxa1).')
  })

  it('reads the same line from either side of the board', () => {
    const facts = moveFacts({
      san: 'Ke2',
      color: 'w',
      fenBefore: QUEENS_FEN,
      bestMove: 'Qxd5+',
      bestLine: ['d1d5', 'e8e7'],
      replyLine: ['d5d1'],
      isBadMove: true,
    })
    expect(speak(facts.headline!, true)).toMatch(/takes your queen/)
    expect(speak(facts.headline!, false)).toMatch(/takes their queen/)
    expect(speak(facts.bestReason ?? '', false)).not.toMatch(/\byour\b/)
  })

  it('falls back to nothing without a position or line', () => {
    expect(moveFacts({ san: 'e4', color: 'w', isBadMove: true })).toEqual({})
  })
})

describe('coachMove structured feedback', () => {
  it('fills headline, best move, reason and pawns lost for a blunder', () => {
    const chess = new Chess(QUEENS_FEN)
    chess.move('Ke2')
    const coached = coachMove(
      8,
      'Ke2',
      { evalCp: 900, bestMove: 'Qxd5+', pv: ['d1d5', 'e8e7'] },
      { evalCp: -900, bestMove: 'Qxd1+', pv: ['d5d1', 'e2f2', 'd1a4'] },
      { before: QUEENS_FEN, after: chess.fen() }
    )
    expect(coached.tag).toBe('blunder')
    expect(speak(coached.headline!, true)).toBe('Qxd1+ takes your queen on d1.')
    expect(coached.bestMove).toBe('Qxd5+')
    expect(coached.bestReason).toBe('Qxd5+ wins a queen.')
    expect(coached.lossPawns).toBe(18)
    expect(coached.explanation).toContain('Ke2')
  })

  it('carries the motif through and explains an allowed back-rank mate', () => {
    const before = '3r2k1/5ppp/8/8/8/8/P4PPP/6K1 w - - 0 1'
    const chess = new Chess(before)
    chess.move('a3')
    const coached = coachMove(
      8,
      'a3',
      { evalCp: 0, bestMove: 'h3', pv: ['h2h3'] },
      { evalCp: -100000, mate: -1, bestMove: 'Rd1#', pv: ['d8d1'] },
      { before, after: chess.fen() }
    )
    expect(coached.motif).toBe('back-rank-mate')
    expect(coached.mateIn).toBe(1)
    expect(coached.mateLine).toEqual(['Rd1#'])
    expect(speak(coached.headline!, true)).toContain('back-rank mate')
  })

  it('gives good moves a headline but no best-move row', () => {
    const coached = coachMove(8, 'Nf3', { evalCp: 20, bestMove: 'Nf3' }, { evalCp: 20, bestMove: 'e5' })
    expect(coached.headline).toBeTruthy()
    expect(coached.bestMove).toBeUndefined()
    expect(coached.lossPawns).toBeUndefined()
  })
})
