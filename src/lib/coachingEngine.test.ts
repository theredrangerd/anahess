import { describe, it, expect } from 'vitest'
import { coachGame, coachMove } from './coachingEngine'
import type { EvalResult } from '../types'
import { CHECKMATE_CP } from './stockfishEngine'

function evalSeq(cps: number[]): EvalResult[] {
  return cps.map((evalCp) => ({ evalCp, bestMove: 'e4' }))
}

describe('coachGame', () => {
  it('tags the first 8 plies as book with no commentary', () => {
    const moves = Array(8).fill('e4')
    const evals = evalSeq(Array(8).fill(20))
    const { coachedMoves } = coachGame(moves, evals)

    for (const m of coachedMoves) {
      expect(m.tag).toBe('book')
      expect(m.explanation).toBe('')
    }
  })

  it('tags a ~300cp swing with no material hanging as a mistake, not a blunder (no FEN data)', () => {
    // ply 8 is even -> White to move. Eval drops from +20 to -280 = 300cp loss for White.
    // Played move ('Nf3') differs from bestMove ('e4') so the loss-based bucketing applies.
    // No fenBefore/fenAfterReply given -> hangsMaterial can't be established, so even a big
    // swing tops out at 'mistake': 'blunder' is reserved for an actual hung piece.
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('mistake')
    expect(coachedMoves[8].explanation.length).toBeGreaterThan(0)
    expect(summary.blunders).toBe(0)
    expect(summary.mistakes).toBe(1)
  })

  it('tags a ~300cp swing as a blunder when the swing comes with an actual hung piece', () => {
    // Same eval swing as above, but this time fenAtPly shows White's material dropping by a
    // rook's worth between right before the move and two plies later (the opponent's reply) —
    // a real hung piece, not just a bad-looking eval.
    const FULL_MATERIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const WHITE_ROOK_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1'
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const fenAtPly = [
      ...Array(7).fill(FULL_MATERIAL_FEN),
      FULL_MATERIAL_FEN, // fenAtPly[7]: position right before ply 8's move
      FULL_MATERIAL_FEN, // fenAtPly[8]: unused for this check
      WHITE_ROOK_GONE_FEN, // fenAtPly[9]: after the reply, White's rook is gone
    ]
    const { coachedMoves, summary } = coachGame(moves, evals, fenAtPly)

    expect(coachedMoves[8].tag).toBe('blunder')
    expect(coachedMoves[8].explanation.length).toBeGreaterThan(0)
    expect(summary.blunders).toBe(1)
  })

  it('does not tag a blunder when material drops but the move barely lost eval (loss already forced)', () => {
    // Real game (Italian, 11...Bxf2+ 12.Kf1 Bxe1): after Bxf2+ the e1 rook is lost whichever
    // way White's king goes — Kh1 allows ...Bxe1 just the same. The engine's eval before the
    // move already priced that in (-6.54), and Kf1 only cost ~30cp more. The rook vanishing
    // two plies later isn't something Kf1 did. Evals are the app's actual depth-12 output.
    const fenBefore = 'r1bq3r/pppp1Bkp/2n5/8/4n3/1Q3N2/P4bPP/RN2R1K1 w - - 0 12'
    const fenAfterReply = 'r1bq3r/pppp1Bkp/2n5/8/4n3/1Q3N2/P5PP/RN2bK2 w - - 0 13'
    const prevEval: EvalResult = { evalCp: -654, bestMove: 'Kh1', secondBestEvalCp: -686 }
    const currentEval: EvalResult = { evalCp: -684, bestMove: 'Bxe1' }
    const move = coachMove(22, 'Kf1', prevEval, currentEval, { before: fenBefore, afterReply: fenAfterReply })
    // Already lost at -6.5, so 30cp more is under 1 win% point: excellent (chess.com agrees).
    expect(move.tag).toBe('excellent')
  })

  it('tags a hung piece that costs a moderate amount of eval as a mistake, not a blunder', () => {
    // Material drops by a rook, but the engine says the move only cost 150cp versus the best
    // alternative — compensation or an already-bad position — so it's not a blunder.
    const FULL_MATERIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const WHITE_ROOK_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1'
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'e4' }
    const currentEval: EvalResult = { evalCp: -130, bestMove: 'e5' }
    const move = coachMove(8, 'Nf3', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_ROOK_GONE_FEN })
    expect(move.tag).toBe('mistake')
  })

  it('does not tag a blunder for a hung piece when the opponent already had a forced mate', () => {
    // Every move gets mated — the mate wasn't handed over by THIS move, so even with material
    // dropping it isn't a blunder.
    const FULL_MATERIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const WHITE_ROOK_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1'
    const prevEval: EvalResult = { evalCp: -2000, bestMove: 'Kh1', mate: -4 }
    const currentEval: EvalResult = { evalCp: -2000, bestMove: 'Qh2', mate: -3 }
    const move = coachMove(8, 'Kf1', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_ROOK_GONE_FEN })
    expect(move.tag).not.toBe('blunder')
  })

  it('judges loss in win% terms: a ~60cp drop while already +3 is only good, not an inaccuracy', () => {
    // Real game, 9.Bxf7+ at depth 18: +3.24 before, +2.67 after. At +3 White wins either
    // way — that 57cp barely moves the needle (~4 win% points), unlike 57cp near equality.
    const prevEval: EvalResult = { evalCp: 324, bestMove: 'Bxg7' }
    const currentEval: EvalResult = { evalCp: 267, bestMove: 'Kf8' }
    expect(coachMove(16, 'Bxf7+', prevEval, currentEval).tag).toBe('good')
  })

  it('still tags the same ~60cp drop near equality as an inaccuracy', () => {
    const prevEval: EvalResult = { evalCp: 30, bestMove: 'Nc3' }
    const currentEval: EvalResult = { evalCp: -30, bestMove: 'e5' }
    expect(coachMove(16, 'a3', prevEval, currentEval).tag).toBe('inaccuracy')
  })

  it('treats throwing away a forced mate for a merely winning position as a big loss', () => {
    // White had mate in 3; after the move the engine says just +4. Raw cp can't express
    // that (mate positions don't carry a meaningful evalCp), but win% can: 100% -> ~81%.
    const prevEval: EvalResult = { evalCp: 0, bestMove: 'Qh7+', mate: 3 }
    const currentEval: EvalResult = { evalCp: 400, bestMove: 'Kf8' }
    expect(coachMove(16, 'Qd3', prevEval, currentEval).tag).toBe('mistake')
  })

  it('does not tag delivering checkmate as a mistake when it is not the engine\'s chosen mate', () => {
    // Real engine output (depth 16): with Ra8# and Qd8# both available, the engine picked
    // Ra8#. The mated position comes back as mate 0, which StockfishEngine resolves into a
    // decisive White-perspective evalCp (CHECKMATE_CP) since mate 0 itself has no sign.
    const prevEval: EvalResult = { evalCp: 0, bestMove: 'Ra8#', mate: 1 }
    const currentEval: EvalResult = { evalCp: CHECKMATE_CP, bestMove: '(none)', mate: 0 }
    expect(coachMove(20, 'Qd8#', prevEval, currentEval).tag).toBe('excellent')
  })

  it('tags allowing mate in 1 as a blunder even though no material is lost', () => {
    // Real position: 4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w — Rd7?? lets ...Re1# land.
    const prevEval: EvalResult = { evalCp: 0, bestMove: 'f3' }
    const currentEval: EvalResult = { evalCp: 0, bestMove: 'Re1#', mate: -1 }
    const move = coachMove(20, 'Rd7', prevEval, currentEval)
    expect(move.tag).toBe('blunder')
    expect(move.explanation).toContain('mate in 1')
  })

  it('shows the mating line when the engine line ends in checkmate', () => {
    const prevEval: EvalResult = { evalCp: 0, bestMove: 'f3' }
    const currentEval: EvalResult = { evalCp: 0, bestMove: 'Re1#', mate: -1, pv: ['e8e1'] }
    const move = coachMove(20, 'Rd7', prevEval, currentEval, { after: '4r1k1/3R1ppp/8/8/8/8/5PPP/6K1 b - - 1 1' })
    expect(move.mateLine).toEqual(['Re1#'])
  })

  it('drops a mating line that stops before the mate (short engine line)', () => {
    // Shallow searches return short lines; "the mate" must not show moves that never mate.
    const prevEval: EvalResult = { evalCp: 0, bestMove: 'f3' }
    const currentEval: EvalResult = { evalCp: 0, bestMove: 'Re7', mate: -3, pv: ['e8e7'] }
    const move = coachMove(20, 'Rd7', prevEval, currentEval, { after: '4r1k1/3R1ppp/8/8/8/8/5PPP/6K1 b - - 1 1' })
    expect(move.mateIn).toBe(3)
    expect(move.mateLine).toBeUndefined()
  })

  it('does not call allowing a distant mate in an already-lost position a blunder', () => {
    // -8 to "mated in 15" barely changes anything: White was losing either way.
    const prevEval: EvalResult = { evalCp: -800, bestMove: 'Kh1' }
    const currentEval: EvalResult = { evalCp: -900, bestMove: 'Qd2', mate: -15 }
    expect(coachMove(20, 'Kg1', prevEval, currentEval).tag).not.toBe('blunder')
  })

  it('tags stalemating the opponent from a winning position as a blunder', () => {
    // Real position: 7k/8/6K1/8/8/8/8/5Q2 w — Qf8# was mate, Qf7 is stalemate.
    const prevEval: EvalResult = { evalCp: 0, bestMove: 'Qf8#', mate: 1 }
    const currentEval: EvalResult = { evalCp: 0, bestMove: '(none)' }
    const move = coachMove(20, 'Qf7', prevEval, currentEval, { after: '7k/5Q2/6K1/8/8/8/8/8 b - - 1 1' })
    expect(move.tag).toBe('blunder')
    expect(move.explanation).toContain('stalemate')
  })

  it('tags a piece lost later in the engine line (after a check) as a blunder', () => {
    // Real game, 11.Re1? (depth 16): ...Bxf2+ Kh1 Bxe1 wins the rook. The opponent's actual
    // reply only took a pawn, so a window ending at the reply missed it.
    const prevEval: EvalResult = { evalCp: -224, bestMove: 'Nc3' }
    const currentEval: EvalResult = {
      evalCp: -701,
      bestMove: 'Bxf2+',
      pv: ['c5f2', 'g1h1', 'f2e1', 'b1a3', 'e1b4', 'f7d5', 'e4c5', 'b3b2'],
    }
    const move = coachMove(20, 'Re1', prevEval, currentEval, {
      before: 'r1bq3r/pppp1Bkp/2n5/2b5/4n3/1Q3N2/P4PPP/RN3RK1 w - - 0 11',
      after: 'r1bq3r/pppp1Bkp/2n5/2b5/4n3/1Q3N2/P4PPP/RN2R1K1 b - - 1 11',
      afterReply: 'r1bq3r/pppp1Bkp/2n5/8/4n3/1Q3N2/P4bPP/RN2R1K1 w - - 0 12',
    })
    expect(move.tag).toBe('blunder')
  })

  it('tags giving a bishop for a pawn as a blunder (net loss of 2)', () => {
    // Real game, 10.Bxg7+? (depth 16): ...Kxg7 and White is down a bishop for a pawn.
    const prevEval: EvalResult = { evalCp: 198, bestMove: 'Nc3' }
    const currentEval: EvalResult = {
      evalCp: -224,
      bestMove: 'Kxg7',
      pv: ['f8g7', 'f7d5', 'e4f6', 'b3c3', 'd8e7', 'a2a3', 'e7d6', 'f1d1'],
    }
    const move = coachMove(18, 'Bxg7+', prevEval, currentEval, {
      before: 'r1bq1k1r/pppp1Bpp/2n5/2b5/4n3/1Q3N2/PB3PPP/RN3RK1 w - - 1 10',
      after: 'r1bq1k1r/pppp1BBp/2n5/2b5/4n3/1Q3N2/P4PPP/RN3RK1 b - - 0 10',
      afterReply: 'r1bq3r/pppp1Bkp/2n5/2b5/4n3/1Q3N2/P4PPP/RN3RK1 w - - 0 11',
    })
    expect(move.tag).toBe('blunder')
  })

  it('does not tag a forced loss (a fork every move allows) as a brilliant sacrifice', () => {
    // Real position (depth 16): ...Nc2+ forks king and rook. Ke2 is best, but the second-best
    // line Kd2 Nxa1 Rxa1 loses material too — so the rook wasn't sacrificed, it was lost.
    const prevEval: EvalResult = {
      evalCp: 17,
      bestMove: 'Ke2',
      secondBestEvalCp: 4,
      pv: ['e1e2', 'c2a1', 'h1d1', 'g8f8', 'd1d8', 'f8e7', 'd8c8', 'e7d7'],
      secondPv: ['e1d2', 'c2a1', 'h1a1', 'g8f8', 'a1a7', 'f8e7', 'd2c3', 'g7g6'],
    }
    const currentEval: EvalResult = {
      evalCp: 8,
      bestMove: 'Nxa1',
      pv: ['c2a1', 'h1d1', 'g8f8', 'd1d8', 'f8e7', 'd8c8', 'e7d6', 'c8d8'],
    }
    const move = coachMove(20, 'Ke2', prevEval, currentEval, {
      before: '2b3k1/ppp2ppp/8/8/8/8/2n2PPP/R3K2R w - - 0 1',
      after: '2b3k1/ppp2ppp/8/8/8/8/2n1KPPP/R6R b - - 1 1',
      afterReply: '2b3k1/ppp2ppp/8/8/8/8/4KPPP/n6R w - - 0 2',
    })
    expect(move.tag).toBe('best')
  })

  it('tags a ~150cp swing after book as a mistake (White move, eval drops)', () => {
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -130, -130])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('mistake')
    expect(summary.mistakes).toBe(1)
  })

  it('tags a ~70cp swing after book as an inaccuracy (White move, eval drops)', () => {
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -50, -50])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('inaccuracy')
    expect(summary.inaccuracies).toBe(1)
  })

  it('tags a move matching the best move as best/good with no penalty', () => {
    const moves = Array(10).fill('e4')
    const evals = evalSeq([...Array(9).fill(20), 25])
    const { coachedMoves } = coachGame(moves, evals)

    expect(['best', 'good']).toContain(coachedMoves[9].tag)
  })

  // The best-move comparison must consult evals[ply - 1].bestMove — the engine's
  // recommendation for the position BEFORE the move — not evals[ply].bestMove,
  // which is advice for the opponent's reply. These two tests deliberately give
  // evals[8] and evals[9] DIFFERENT bestMove values so the wrong index fails.
  it('tags the move as best when it matches the previous position\'s engine best move', () => {
    const moves = [...Array(9).fill('e4'), 'Bc4']
    const evals = evalSeq([...Array(9).fill(20), 25])
    evals[8] = { evalCp: 20, bestMove: 'Bc4' } // engine's advice AT ply 9
    evals[9] = { evalCp: 25, bestMove: 'Nf6' } // advice for the opponent's reply

    const { coachedMoves } = coachGame(moves, evals)
    expect(coachedMoves[9].tag).toBe('best')
  })

  it('does not tag the move as best when it only matches the following position\'s best move', () => {
    const moves = [...Array(9).fill('e4'), 'Nf6']
    const evals = evalSeq([...Array(9).fill(20), 25])
    evals[8] = { evalCp: 20, bestMove: 'Bc4' } // engine wanted Bc4 at ply 9
    evals[9] = { evalCp: 25, bestMove: 'Nf6' } // Nf6 is advice for the REPLY, not this move

    // Tiny (5cp) loss and not the literal engine pick -> excellent, not best.
    const { coachedMoves } = coachGame(moves, evals)
    expect(coachedMoves[9].tag).toBe('excellent')
  })

  it('tags a near-zero-loss move that differs from the engine best move as excellent, not best', () => {
    const moves = [...Array(9).fill('e4'), 'Nf3'] // played move differs from bestMove ('e4')
    const evals = evalSeq([...Array(9).fill(20), 25])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('excellent')
  })

  it('tags a real but modest loss (20-49cp) as good', () => {
    // ply 8 is even -> White to move. Eval drops from +20 to -10 = 30cp loss for White.
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -10, -10])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('good')
  })

  it('tags a Black move as a mistake (not blunder, no material hanging) when the eval rises after it', () => {
    // ply 9 is odd -> Black to move. Eval rising in White's favor from +20 to +330 is a
    // 310cp loss for Black even though the White-perspective number went up. Played move
    // ('Nf3') differs from bestMove ('e4') so this exercises loss-based bucketing, not the
    // best-move shortcut. No FEN data -> no hung piece established, so this tops out at
    // 'mistake' rather than 'blunder'.
    const moves = [...Array(9).fill('e4'), 'Nf3']
    const evals = evalSeq([...Array(9).fill(20), 330])
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('mistake')
    expect(summary.blunders).toBe(0)
    expect(summary.mistakes).toBe(1)
  })

  it('tags a Black move as excellent (not penalized) when the eval drops after it (good for Black)', () => {
    // ply 9 is odd -> Black to move. Eval dropping (better for Black) should not be penalized.
    // Played move differs from bestMove so this exercises loss-based bucketing. The negative
    // loss (position improved) lands well under the 'good' band, so it's 'excellent'.
    const moves = [...Array(9).fill('e4'), 'Nf3']
    const evals = evalSeq([...Array(9).fill(20), -100])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[9].tag).toBe('excellent')
  })

  // `mate` is White-perspective (see EvalResult). "You handed the opponent a
  // forced mate" is therefore mate < 0 after a White move and mate > 0 after a
  // Black move — the direction depends on who just moved. Handing over a
  // forced mate no longer auto-tags 'blunder' by itself: that can come from a
  // slow, cumulative slide with nothing concretely hanging on this exact
  // move, which isn't the "active mistake" (a hung piece) 'blunder' is
  // reserved for now. It's still judged by the normal loss buckets, and only
  // escalates to 'blunder' when a piece is actually left hanging alongside it.
  it('tags handing over a forced mate as a blunder even with nothing left hanging', () => {
    // ply 8 is even -> White just moved, and now Black has forced mate (mate: -3) where
    // before there was none. Allowing mate is an active error in its own right — the
    // classic case is a back-rank mate, where no material is lost before the mate lands.
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals: EvalResult[] = evalSeq([...Array(8).fill(20), -130, -130])
    evals[8] = { evalCp: -130, bestMove: 'e4', mate: -3 }
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).toBe('blunder')
    expect(coachedMoves[8].explanation).toContain('mate in 3')
    expect(summary.blunders).toBe(1)
  })

  it('tags a missed forced mate as a blunder when a piece is also left hanging', () => {
    // Same fixture as above, but fenAtPly now shows White's rook disappearing between right
    // before the move and two plies later — an actual hung piece alongside the missed mate.
    const FULL_MATERIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const WHITE_ROOK_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1'
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals: EvalResult[] = evalSeq([...Array(8).fill(20), -130, -130])
    evals[8] = { evalCp: -130, bestMove: 'e4', mate: -3 }
    const fenAtPly = [
      ...Array(7).fill(FULL_MATERIAL_FEN),
      FULL_MATERIAL_FEN, // fenAtPly[7]: position right before ply 8's move
      FULL_MATERIAL_FEN, // fenAtPly[8]: unused for this check
      WHITE_ROOK_GONE_FEN, // fenAtPly[9]: after the reply, White's rook is gone
    ]
    const { coachedMoves, summary } = coachGame(moves, evals, fenAtPly)

    expect(coachedMoves[8].tag).toBe('blunder')
    expect(coachedMoves[8].explanation).toContain('mate in 3')
    expect(summary.blunders).toBe(1)
  })

  it('does not tag a blunder when the mover is the one delivering the forced mate', () => {
    // ply 8 (White just moved) with a White-perspective mate of +3 means WHITE
    // has the forced mate — that is a great move, not a blunder.
    const moves = Array(10).fill('e4')
    const evals: EvalResult[] = evalSeq([...Array(8).fill(20), 25, 25])
    evals[8] = { evalCp: 25, bestMove: 'e4', mate: 3 }
    const { coachedMoves, summary } = coachGame(moves, evals)

    expect(coachedMoves[8].tag).not.toBe('blunder')
    expect(summary.blunders).toBe(0)

    // ...and symmetrically for Black: mate < 0 after a Black move is Black mating.
    const blackEvals: EvalResult[] = evalSeq([...Array(9).fill(20), 25])
    blackEvals[9] = { evalCp: 25, bestMove: 'e4', mate: -3 }
    const black = coachGame(moves, blackEvals)
    expect(black.coachedMoves[9].tag).not.toBe('blunder')
  })

  it('varies the phrasing across multiple best-tagged moves instead of repeating one line', () => {
    // 6 moves, each matching the engine's recommended move at the prior ply -> all tagged 'best'.
    const moves = Array(6).fill('e4')
    const evals: EvalResult[] = evalSeq(Array(6).fill(20))
    const { coachedMoves } = coachGame([...Array(8).fill('e4'), ...moves], [...evalSeq(Array(8).fill(20)), ...evals])

    const bestExplanations = coachedMoves.filter((m) => m.tag === 'best').map((m) => m.explanation)
    expect(new Set(bestExplanations).size).toBeGreaterThan(1)
  })

  it('includes the approximate pawn loss in a mistake explanation', () => {
    // Same fixture as the "~300cp swing, no material hanging" mistake test above: 300cp = 3.0 pawns.
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const { coachedMoves } = coachGame(moves, evals)

    expect(coachedMoves[8].explanation).toContain('3.0')
  })

  it('produces an encouraging summary mentioning blunder count', () => {
    // Reuses the "blunder when a piece is also left hanging" fixture above so the summary
    // reflects a real hung-piece blunder rather than a bare eval swing.
    const FULL_MATERIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const WHITE_ROOK_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1'
    const moves = [...Array(8).fill('e4'), 'Nf3', 'e4']
    const evals = evalSeq([...Array(8).fill(20), -280, -280])
    const fenAtPly = [
      ...Array(7).fill(FULL_MATERIAL_FEN),
      FULL_MATERIAL_FEN,
      FULL_MATERIAL_FEN,
      WHITE_ROOK_GONE_FEN,
    ]
    const { summary } = coachGame(moves, evals, fenAtPly)

    expect(summary.summaryText).toMatch(/1 blunder/i)
  })
})

describe('coachGame book window', () => {
  // Real game + depth-16 evals: Scholar's mate. 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#
  const moves = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']
  const evals: EvalResult[] = [
    { evalCp: 7, bestMove: 'e5' },
    { evalCp: 13, bestMove: 'Nf3' },
    { evalCp: 0, bestMove: 'Nf6' },
    { evalCp: 22, bestMove: 'Nf3' },
    { evalCp: -4, bestMove: 'Qf3' },
    { evalCp: 0, bestMove: 'Qxf7#', mate: 1 },
    { evalCp: CHECKMATE_CP, bestMove: '(none)', mate: 0 },
  ]
  const fenAtPly = [
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2',
    'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2',
    'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3',
    'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
    'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4',
  ]

  it('judges a losing move inside the opening window instead of hiding it as book', () => {
    const { coachedMoves, summary } = coachGame(moves, evals, fenAtPly)
    expect(coachedMoves.slice(0, 5).map((m) => m.tag)).toEqual(['book', 'book', 'book', 'book', 'book'])
    expect(coachedMoves[5].tag).toBe('blunder')
    expect(coachedMoves[6].tag).toBe('best')
    expect(summary.blunders).toBe(1)
  })

  it('keeps moves of a known named opening as book even when the engine dislikes them', () => {
    // Latvian Gambit (1.e4 e5 2.Nf3 f5) is a recognized, if dubious, opening.
    const latvian = ['e4', 'e5', 'Nf3', 'f5']
    const latvianEvals = evalSeq([30, 30, 40, 200])
    const { coachedMoves } = coachGame(latvian, latvianEvals)
    expect(coachedMoves[3].tag).toBe('book')
  })
})

describe('coachMove', () => {
  // Exercises the single-move entry point used to coach a variation move
  // as it's played, outside a full-game batch (see App.tsx's analyze-as-
  // you-go path). Same tagging rules as coachGame, just called one move
  // at a time with an explicit "eval of the position before this move".
  it('tags a book-ply move with no commentary, even with no prevEval', () => {
    const move = coachMove(0, 'e4', undefined, { evalCp: 20, bestMove: 'e4' })
    expect(move).toEqual({ ply: 0, tag: 'book', explanation: '' })
  })

  it('tags a post-book move against an explicit prevEval the same way coachGame would', () => {
    // No fenBefore/fenAfterReply -> no hung piece established, so this 280cp swing tops
    // out at 'mistake' rather than 'blunder' (see the material-hang blunder tests below).
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'e4' }
    const currentEval: EvalResult = { evalCp: -280, bestMove: 'e4' }
    const move = coachMove(8, 'Nf3', prevEval, currentEval)

    expect(move.tag).toBe('mistake')
    expect(move.explanation).toContain('3.0')
  })

  it('tags a move matching prevEval.bestMove as best', () => {
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'Bc4' }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Nf6' }
    expect(coachMove(9, 'Bc4', prevEval, currentEval).tag).toBe('best')
  })

  // fenBefore/fenAfterReply are optional and only feed the brilliant/sacrifice
  // check (see material.test.ts for materialBalance/isMaterialSacrifice
  // coverage) — these two FENs differ only by White's queen, standing in for
  // "queen sac'd on move 9, recaptured on move 10".
  const FULL_MATERIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const WHITE_QUEEN_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1'

  it("tags the engine's best move as brilliant when it sacrifices material, holds, AND had a comparable alternative", () => {
    // secondBestEvalCp trails by a small-but-real margin (~7 win%) -> a quiet alternative existed, not a forced move.
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'Qxh7', secondBestEvalCp: -60 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('brilliant')
  })

  it('still tags a real sacrifice brilliant when the second-best line keeps its material', () => {
    // Second-best line is quiet development — the alternative didn't lose anything, so
    // giving up the queen was a choice, not forced.
    const prevEval: EvalResult = {
      evalCp: 20,
      bestMove: 'Qxh7',
      secondBestEvalCp: -60,
      secondPv: ['g1f3', 'g8f6', 'b1c3', 'b8c6'],
    }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, {
      before: FULL_MATERIAL_FEN,
      afterReply: WHITE_QUEEN_GONE_FEN,
    })
    expect(move.tag).toBe('brilliant')
  })

  it('does not tag a non-sacrificing best move as brilliant', () => {
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'e4', secondBestEvalCp: 0 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'e5' }
    const move = coachMove(8, 'e4', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: FULL_MATERIAL_FEN })
    expect(move.tag).toBe('best')
  })

  it('does not tag a move as brilliant when fenBefore/fenAfterReply are omitted', () => {
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'Qxh7', secondBestEvalCp: -60 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    expect(coachMove(8, 'Qxh7', prevEval, currentEval).tag).toBe('best')
  })

  it('does not tag a sacrifice as brilliant when an equally good alternative existed (second-best within ~3 win%)', () => {
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'Qxh7', secondBestEvalCp: 0 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('best')
  })

  it('does not tag a sacrifice as brilliant when the mate is trivially short (mate in 2)', () => {
    const prevEval: EvalResult = { evalCp: 900, bestMove: 'Qxh7', mate: 2 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('best')
  })

  describe('sacrifice persistence along the engine line', () => {
    // White plays Ra8 into ...Rxa8; Qh1 sits on the long diagonal.
    const fenBefore = '3rk3/8/8/8/8/8/8/R3K2Q w - - 0 1'
    const fenAfter = 'R2rk3/8/8/8/8/8/8/4K2Q b - - 1 1'
    const fenAfterReply = 'r3k3/8/8/8/8/8/8/4K2Q w - - 0 2'
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'Ra8', secondBestEvalCp: -60 }

    it('is not brilliant when the line wins the material straight back (a trade)', () => {
      const currentEval: EvalResult = { evalCp: 25, bestMove: 'Qxa8+', pv: ['d8a8', 'h1a8', 'e8d7', 'a8a4'] }
      const move = coachMove(8, 'Ra8', prevEval, currentEval, { before: fenBefore, after: fenAfter, afterReply: fenAfterReply })
      expect(move.tag).toBe('best')
    })

    it('is brilliant when the line keeps the material down', () => {
      const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kd1', pv: ['d8a8', 'e1d1', 'a8a7', 'd1e2'] }
      const move = coachMove(8, 'Ra8', prevEval, currentEval, { before: fenBefore, after: fenAfter, afterReply: fenAfterReply })
      expect(move.tag).toBe('brilliant')
    })
  })

  it('does not tag a sacrifice as brilliant when it was the only good move (forced) — big gap to the second-best line', () => {
    // secondBestEvalCp is 350cp worse than evalCp — nothing else came close, so this wasn't
    // "the best among other decent options", it was basically the only real move.
    const prevEval: EvalResult = { evalCp: 300, bestMove: 'Qxh7', secondBestEvalCp: -50 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('best')
  })

  it('does not tag a sacrifice as brilliant when no second-best-line data is available', () => {
    // No secondBestEvalCp at all (e.g. too few legal moves for the engine to report a real
    // multipv-2 line) — treated the same as "forced", not brilliant.
    const prevEval: EvalResult = { evalCp: 20, bestMove: 'Qxh7' }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('best')
  })

  it('tags a sacrifice in a forced mating attack as brilliant even with no comparable-alternative data', () => {
    // prevEval.mate set (a forced mate was already on the board before this move) always counts
    // as "had a comparable alternative" — finding the precise winning sac in a mating attack IS
    // the brilliancy case, regardless of multipv data.
    const prevEval: EvalResult = { evalCp: 900, bestMove: 'Qxh7', mate: 3 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('brilliant')
  })

  it('does not tag a sacrifice as brilliant when the position was already decided (blowout guard)', () => {
    // evalCp 900, secondBestEvalCp 850 — only a 50cp gap, which the old flat-cp threshold
    // (150) would have happily called "comparable". But both lines are >95% win probability:
    // the game is already decided, so giving up material here isn't a meaningful risk.
    const prevEval: EvalResult = { evalCp: 900, bestMove: 'Qxh7', secondBestEvalCp: 850 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('best')
  })

  it('does not tag a sacrifice as brilliant when the raw cp gap is small but win% gap is not (near equality)', () => {
    // evalCp 30, secondBestEvalCp -100 — only a 130cp raw gap (under the old 150cp threshold,
    // this would have passed as "comparable"). But near equality the logistic curve is steep:
    // that swing is actually ~52.8% vs ~40.9% win probability, a real ~12-point difference in
    // practical winning chances, not noise — so it correctly reads as NOT comparable.
    const prevEval: EvalResult = { evalCp: 30, bestMove: 'Qxh7', secondBestEvalCp: -100 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('best')
  })

  it('does not tag a sacrifice as brilliant deep in an already-winning position, even with a close second-best line', () => {
    // evalCp 700, secondBestEvalCp 500 — both lines are solidly winning (~92.9% vs ~86.3% for
    // the mover), only a ~6.6-point real gap in practical winning chances. The tightened
    // BLOWOUT_WIN_PCT_MARGIN (25) now excludes this: at ~92.9% win probability the game is
    // already comfortably decided, so a sac here isn't a meaningful risk worth calling
    // "brilliant" — 'brilliant' is reserved for genuinely balanced, hard-to-read positions.
    const prevEval: EvalResult = { evalCp: 700, bestMove: 'Qxh7', secondBestEvalCp: 500 }
    const currentEval: EvalResult = { evalCp: 25, bestMove: 'Kxh7' }
    const move = coachMove(8, 'Qxh7', prevEval, currentEval, { before: FULL_MATERIAL_FEN, afterReply: WHITE_QUEEN_GONE_FEN })
    expect(move.tag).toBe('best')
  })
})

describe('coachGame with fenAtPly', () => {
  const FULL_MATERIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const WHITE_QUEEN_GONE_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1'

  it('threads fenAtPly through to detect a brilliant sacrifice in a full-game batch', () => {
    // ply 8 (White, 'Qxh7') is the engine's top pick and sacrifices the queen;
    // ply 9 (Black, 'Kxh7') is the recapture that shows up as White's material loss.
    const moves = [...Array(8).fill('e4'), 'Qxh7', 'Kxh7']
    const evals = evalSeq([...Array(8).fill(20), 25, 25])
    // secondBestEvalCp trails by a small-but-real margin -> a real alternative existed, not forced.
    evals[7] = { evalCp: 20, bestMove: 'Qxh7', secondBestEvalCp: -60 }
    const fenAtPly = [
      ...Array(7).fill(FULL_MATERIAL_FEN),
      FULL_MATERIAL_FEN, // fenAtPly[7]: position right before ply 8's move
      FULL_MATERIAL_FEN, // fenAtPly[8]: unused for this check
      WHITE_QUEEN_GONE_FEN, // fenAtPly[9]: after the recapture, White's queen is gone
    ]

    const { coachedMoves } = coachGame(moves, evals, fenAtPly)
    expect(coachedMoves[8].tag).toBe('brilliant')
  })

  it('caps brilliant moves at one per side per game', () => {
    // Two queen sacs by White (plies 8 and 12); only one may keep the tag.
    const moves = [...Array(8).fill('e4'), 'Qxh7', 'Kxh7', 'e4', 'e5', 'Qxh7', 'Kxh7']
    const evals = evalSeq([...Array(8).fill(20), 25, 25, 20, 20, 25, 25])
    evals[7] = { evalCp: 20, bestMove: 'Qxh7', secondBestEvalCp: -60 }
    evals[11] = { evalCp: 20, bestMove: 'Qxh7', secondBestEvalCp: -60 }
    const fenAtPly = [
      ...Array(8).fill(FULL_MATERIAL_FEN),
      FULL_MATERIAL_FEN,
      WHITE_QUEEN_GONE_FEN, // fenAtPly[9]: after first recapture
      ...Array(2).fill(WHITE_QUEEN_GONE_FEN),
      WHITE_QUEEN_GONE_FEN,
      WHITE_QUEEN_GONE_FEN,
    ]
    // Make the second sac's "before" full-material so it registers as a sacrifice too.
    fenAtPly[11] = FULL_MATERIAL_FEN
    const { coachedMoves } = coachGame(moves, evals, fenAtPly)
    const brilliants = coachedMoves.filter((m) => m.tag === 'brilliant')
    expect(brilliants).toHaveLength(1)
    expect(coachedMoves[12].tag).not.toBe('brilliant')
  })

  it('falls back to non-brilliant tagging when fenAtPly is omitted', () => {
    const moves = [...Array(8).fill('e4'), 'Qxh7', 'Kxh7']
    const evals = evalSeq([...Array(8).fill(20), 25, 25])
    evals[7] = { evalCp: 20, bestMove: 'Qxh7' }

    const { coachedMoves } = coachGame(moves, evals)
    expect(coachedMoves[8].tag).toBe('best')
  })
})
