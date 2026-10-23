import { describe, it, expect } from 'vitest'
import { describeGame, describeSavedGame } from './gameStory'
import { createTreeFromMainline, getMainlinePath, attachEval, attachCoaching } from './gameTree'
import type { CoachedMove, EvalResult, MoveTag } from '../types'

const SANS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'd6', 'O-O', 'Nf6']

/** One eval per cp value (White's perspective), one move per eval. */
function game(cps: number[], tags: Partial<Record<number, MoveTag>> = {}) {
  const evals: EvalResult[] = cps.map((evalCp) => ({ evalCp, bestMove: 'e4' }))
  const coachedMoves: CoachedMove[] = cps.map((_, ply) => ({ ply, tag: tags[ply] ?? 'good', explanation: '' }))
  return { moves: SANS.slice(0, cps.length), evals, coachedMoves }
}

describe('describeGame', () => {
  it('says nothing for a game too short to have a shape', () => {
    expect(describeGame({ ...game([0, 10, 20]), playerColor: 'white' })).toBeNull()
  })

  it('calls a game where nobody got an edge tight', () => {
    const text = describeGame({ ...game([10, -20, 30, -10, 20, -30, 10, 0]), playerColor: 'white' })!
    expect(text).toMatch(/^A tight game/)
    expect(text).not.toMatch(/turning point/)
  })

  it('calls out a back-and-forth game by how often the lead changed', () => {
    const text = describeGame({ ...game([0, 200, 200, -200, -200, 200, 200, -200]), playerColor: 'white' })!
    expect(text).toMatch(/lead changed hands 3 times/)
  })

  it('says twice, not "2 times"', () => {
    const text = describeGame({ ...game([0, 200, 200, -200, -200, 200, 200, 200]), playerColor: 'white' })!
    expect(text).toMatch(/changed hands twice/)
  })

  it('names who was better and when the other side took over', () => {
    const text = describeGame({ ...game([0, 200, 200, 200, -200, -200, -200, -200]), playerColor: 'white' })!
    expect(text).toMatch(/^You were better until about move 3, then your opponent took over\./)
    // The 200 -> -200 move is the biggest swing, made by White (the player).
    expect(text).toMatch(/turning point was your 3\. Bc4/)
  })

  it('speaks about the opponent when the player is Black', () => {
    const text = describeGame({ ...game([0, 200, 200, 200, -200, -200, -200, -200]), playerColor: 'black' })!
    expect(text).toMatch(/^Your opponent was better until about move 3, then you took over\./)
  })

  it('names White and Black when the player is unknown', () => {
    const text = describeGame(game([0, 200, 200, 200, -200, -200, -200, -200]))!
    expect(text).toMatch(/^White was better until about move 3, then Black took over\./)
    expect(text).toMatch(/White's 3\. Bc4/)
  })

  it('describes a one-sided game and when the edge started', () => {
    const text = describeGame({ ...game([0, 100, 300, 400, 500, 600, 700, 800]), playerColor: 'white' })!
    expect(text).toMatch(/^You were ahead from about move 2 and never gave it back\./)
  })

  it('describes a small edge as a close game', () => {
    const text = describeGame({ ...game([0, 120, 130, 140, 120, 130, 120, 110]), playerColor: 'white' })!
    expect(text).toMatch(/^A fairly close game — you held a small edge/)
  })

  it('notes a win that slipped away', () => {
    const text = describeGame({ ...game([0, 400, 500, 400, 100, -100, -200, -300]), playerColor: 'white' })!
    expect(text).toMatch(/You were clearly better at one point, but let it slip\./)
  })

  it('notes a comeback', () => {
    const text = describeGame({ ...game([0, -400, -500, -400, -100, 100, 200, 300]), playerColor: 'white' })!
    expect(text).toMatch(/You were in real trouble at one point but fought your way back\./)
  })

  it("names a forced mate rather than a pawn count when the turning point allowed one", () => {
    const g = game([0, 0, 0, 0, 0, 0, 0, 0])
    g.evals[5] = { evalCp: 100000, mate: 2, bestMove: 'x' }
    const text = describeGame({ ...g, playerColor: 'black' })!
    expect(text).toMatch(/turning point was your 3… Bc5, which led to a forced mate/)
  })

  it('counts only the player\'s own slips', () => {
    const g = game([0, 10, 0, 10, 0, 10, 0, 10], { 2: 'mistake', 4: 'inaccuracy', 6: 'inaccuracy', 3: 'blunder' })
    expect(describeGame({ ...g, playerColor: 'white' })).toMatch(/You made 1 mistake and 2 inaccuracies\.$/)
    expect(describeGame({ ...g, playerColor: 'black' })).toMatch(/You made 1 blunder\.$/)
  })

  it('celebrates a game with no slips', () => {
    const text = describeGame({ ...game([0, 10, 0, 10, 0, 10, 0, 10]), playerColor: 'white' })!
    expect(text).toMatch(/You didn't make a single blunder, mistake or inaccuracy\.$/)
  })

  it('counts both sides when the player is unknown', () => {
    const g = game([0, 10, 0, 10, 0, 10, 0, 10], { 2: 'mistake', 3: 'blunder' })
    expect(describeGame(g)).toMatch(/The game had 1 blunder and 1 mistake\.$/)
  })
})

describe('describeSavedGame', () => {
  function analyzedTree(withCoaching: boolean) {
    let tree = createTreeFromMainline(SANS.slice(0, 8), SANS.slice(0, 8).map(() => 'x'))
    const mainline = getMainlinePath(tree)
    mainline.forEach((node, ply) => {
      tree = attachEval(tree, node.id, { evalCp: ply < 4 ? 200 : -200, bestMove: 'e4' })
      if (withCoaching) tree = attachCoaching(tree, node.id, { tag: 'good', explanation: '' })
    })
    return tree
  }

  it('rebuilds the story from the evals stored on the mainline', () => {
    expect(describeSavedGame(analyzedTree(true), 'white')).toMatch(/^You were better until about move 3/)
  })

  it('returns null when the mainline is not fully analyzed', () => {
    expect(describeSavedGame(analyzedTree(false), 'white')).toBeNull()
    expect(describeSavedGame(createTreeFromMainline(['e4'], ['x']), 'white')).toBeNull()
  })
})
