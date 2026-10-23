import { describe, it, expect } from 'vitest'
import { buildGraphSeries, currentPointIndex, pointAtFraction, smoothPath } from './evalGraph'
import { createTreeFromMainline, getMainlinePath, attachEval, attachCoaching, addMove } from './gameTree'

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

function analyzedTree(cps: (number | null)[]) {
  let tree = createTreeFromMainline(['e4', 'e5', 'Nf3', 'Nc6'], [FEN, FEN, FEN, FEN])
  const mainline = getMainlinePath(tree)
  cps.forEach((cp, i) => {
    if (cp !== null) tree = attachEval(tree, mainline[i].id, { evalCp: cp, bestMove: 'e4' })
  })
  return tree
}

describe('buildGraphSeries', () => {
  it('has the start position plus one point per move, root first', () => {
    const tree = analyzedTree([30, 20, 40, 10])
    const series = buildGraphSeries(tree)
    expect(series.ids).toHaveLength(5)
    expect(series.ids[0]).toBe(tree.rootId)
    expect(series.ids.slice(1)).toEqual(getMainlinePath(tree).map((n) => n.id))
  })

  it("converts evals to White's win%, and leaves unanalyzed moves null", () => {
    const series = buildGraphSeries(analyzedTree([0, 400, null, null]))
    expect(series.pcts[0]).toBe(50) // the start counts as even until it has an eval
    expect(series.pcts[1]).toBeCloseTo(50, 5)
    expect(series.pcts[2]).toBeGreaterThan(80)
    expect(series.pcts[3]).toBeNull()
  })

  it('pins forced mates to the top or bottom', () => {
    let tree = analyzedTree([0, 0, 0, 0])
    const mainline = getMainlinePath(tree)
    tree = attachEval(tree, mainline[3].id, { evalCp: 99999, mate: 2, bestMove: 'x' })
    expect(buildGraphSeries(tree).pcts[4]).toBe(100)
  })

  it('carries each move\'s tag', () => {
    let tree = analyzedTree([0, 0, 0, 0])
    const mainline = getMainlinePath(tree)
    tree = attachCoaching(tree, mainline[1].id, { tag: 'blunder', explanation: '' })
    expect(buildGraphSeries(tree).tags[2]).toBe('blunder')
  })
})

describe('currentPointIndex', () => {
  it('maps the root and mainline moves to their points', () => {
    const tree = analyzedTree([0, 0, 0, 0])
    const { ids } = buildGraphSeries(tree)
    expect(currentPointIndex(tree, tree.rootId, ids)).toBe(0)
    expect(currentPointIndex(tree, ids[3], ids)).toBe(3)
  })

  it('puts a variation at the mainline move it branches from', () => {
    const tree = analyzedTree([0, 0, 0, 0])
    const { ids } = buildGraphSeries(tree)
    const { tree: withVariation, nodeId } = addMove(tree, ids[2], 'Nc3', FEN)
    expect(currentPointIndex(withVariation, nodeId, ids)).toBe(2)
  })
})

describe('pointAtFraction', () => {
  it('snaps a horizontal position to the nearest point and clamps the ends', () => {
    expect(pointAtFraction(0, 5)).toBe(0)
    expect(pointAtFraction(1, 5)).toBe(4)
    expect(pointAtFraction(0.5, 5)).toBe(2)
    expect(pointAtFraction(0.4, 5)).toBe(2)
    expect(pointAtFraction(-3, 5)).toBe(0)
    expect(pointAtFraction(9, 5)).toBe(4)
    expect(pointAtFraction(0.5, 1)).toBe(0)
  })
})

describe('smoothPath', () => {
  it('draws nothing for no points and a lone move for one', () => {
    expect(smoothPath([])).toBe('')
    expect(smoothPath([[3, 4]])).toBe('M3,4')
  })

  it('starts at the first point, ends at the last, and curves between', () => {
    const d = smoothPath([[0, 50], [10, 20], [20, 80]])
    expect(d.startsWith('M0,50')).toBe(true)
    expect(d.trim().endsWith('20,80')).toBe(true)
    expect(d.match(/C/g)).toHaveLength(2)
  })

  it('never overshoots the points after a big jump', () => {
    // A plain spline would dip below y=100 here after the flat stretch jumps.
    const pts: [number, number][] = [[0, 50], [10, 50], [20, 50], [30, 100], [40, 100], [50, 100]]
    const d = smoothPath(pts)
    const ys = [...d.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[2]))
    expect(Math.max(...ys)).toBeLessThanOrEqual(100)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(50)
  })
})
