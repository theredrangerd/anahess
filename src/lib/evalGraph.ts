// src/lib/evalGraph.ts
// The numbers behind the eval graph: one win% point per move along the
// mainline (plus the starting position), a smooth curve through them, and
// the mapping between a spot on the graph and a move. Kept free of React so
// it's testable on its own.

import type { GameTree, MoveTag } from '../types'
import { getMainlinePath } from './gameTree'
import { whiteWinPercent } from './winPercent'

export interface GraphSeries {
  /** Node id for each point: the starting position first, then every mainline move. */
  ids: string[]
  /** White's win% at each point, or null where the move isn't analyzed yet. The start counts as even until it has an eval. */
  pcts: (number | null)[]
  /** Move-quality tag at each point (the start has none). */
  tags: (MoveTag | undefined)[]
}

export function buildGraphSeries(tree: GameTree): GraphSeries {
  const root = tree.nodes[tree.rootId]
  const mainline = getMainlinePath(tree)
  const nodes = [root, ...mainline]
  return {
    ids: nodes.map((n) => n.id),
    pcts: nodes.map((n) => (n.eval ? whiteWinPercent(n.eval) : n.id === root.id ? 50 : null)),
    tags: nodes.map((n) => n.coached?.tag),
  }
}

/**
 * Index of the graph point the viewer is "at": the mainline move itself, or
 * the mainline move a variation branches from. 0 is the starting position.
 */
export function currentPointIndex(tree: GameTree, nodeId: string, ids: string[]): number {
  let node = tree.nodes[nodeId]
  while (!node.isMainline && node.parentId && node.id !== tree.rootId) node = tree.nodes[node.parentId]
  return Math.max(0, ids.indexOf(node.id))
}

/** Which point a horizontal position (0 = left edge, 1 = right edge) lands on. */
export function pointAtFraction(fraction: number, pointCount: number): number {
  if (pointCount <= 1) return 0
  const clamped = Math.min(1, Math.max(0, fraction))
  return Math.round(clamped * (pointCount - 1))
}

/**
 * A smooth SVG path through `points` that never overshoots them (monotone
 * cubic, Fritsch–Carlson): a plain spline would swing above 100% or below 0%
 * after a big jump, drawing an eval that never happened.
 */
export function smoothPath(points: [number, number][]): string {
  const n = points.length
  if (n === 0) return ''
  const [x0, y0] = points[0]
  if (n === 1) return `M${x0},${y0}`

  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1][0] - points[i][0])
    slope.push(dx[i] === 0 ? 0 : (points[i + 1][1] - points[i][1]) / dx[i])
  }

  const tangent: number[] = [slope[0]]
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2)
  }
  tangent.push(slope[n - 2])

  // Keep each segment monotone: cap the tangents where they'd overshoot.
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0
      tangent[i + 1] = 0
      continue
    }
    const a = tangent[i] / slope[i]
    const b = tangent[i + 1] / slope[i]
    const size = a * a + b * b
    if (size > 9) {
      const scale = 3 / Math.sqrt(size)
      tangent[i] = scale * a * slope[i]
      tangent[i + 1] = scale * b * slope[i]
    }
  }

  const round = (v: number) => Math.round(v * 100) / 100
  let d = `M${round(x0)},${round(y0)}`
  for (let i = 0; i < n - 1; i++) {
    const [xa, ya] = points[i]
    const [xb, yb] = points[i + 1]
    const third = dx[i] / 3
    d += ` C${round(xa + third)},${round(ya + tangent[i] * third)} ${round(xb - third)},${round(yb - tangent[i + 1] * third)} ${round(xb)},${round(yb)}`
  }
  return d
}
