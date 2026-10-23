// src/components/EvalGraph.tsx
// How the game went at a glance: White's winning chances after every move,
// drawn as a smooth curve. Cream below the curve, walnut above — the same
// split as the eval bar beside the board, so "higher" always means better
// for White. Click or drag to jump to a move.
import { useMemo, useRef } from 'react'
import type { PointerEvent } from 'react'
import type { GameTree, MoveTag } from '../types'
import { buildGraphSeries, currentPointIndex, pointAtFraction, smoothPath } from '../lib/evalGraph'

interface EvalGraphProps {
  tree: GameTree
  currentNodeId: string
  onSelectNode: (nodeId: string) => void
  /** The player's color: only their inaccuracies, mistakes and blunders get a dot. */
  playerColor?: 'white' | 'black'
  /** "large" is the opening view of the game; "strip" is the slim you-are-here version. */
  variant: 'large' | 'strip'
}

const WIDTH = 400
const HEIGHT = { large: 112, strip: 44 }
const PAD_X = 6
const DOT_RADIUS = { large: 3.4, strip: 2.6 }
const DOT_TAGS = new Set<MoveTag>(['inaccuracy', 'mistake', 'blunder'])

export function EvalGraph({ tree, currentNodeId, onSelectNode, playerColor, variant }: EvalGraphProps) {
  const series = useMemo(() => buildGraphSeries(tree), [tree])
  const lastSelected = useRef<number | null>(null)
  const height = HEIGHT[variant]
  const total = series.ids.length - 1
  const x = (i: number) => (total === 0 ? WIDTH / 2 : PAD_X + (i / total) * (WIDTH - 2 * PAD_X))
  const y = (pct: number) => (1 - pct / 100) * height

  // The curve covers the analyzed stretch from the start; it grows as
  // analysis catches up rather than waiting for the whole game.
  const analyzed: [number, number][] = []
  for (let i = 0; i < series.pcts.length; i++) {
    const pct = series.pcts[i]
    if (pct === null) break
    analyzed.push([x(i), y(pct)])
  }
  if (analyzed.length < 2) return null

  const line = smoothPath(analyzed)
  const first = analyzed[0]
  const last = analyzed[analyzed.length - 1]
  const area = `${line} L${last[0]},${height} L${first[0]},${height} Z`

  const here = currentPointIndex(tree, currentNodeId, series.ids)
  const herePct = series.pcts[here]
  const radius = DOT_RADIUS[variant]
  const clampY = (v: number) => Math.min(height - radius - 1, Math.max(radius + 1, v))

  function select(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0) return
    const viewX = ((event.clientX - rect.left) / rect.width) * WIDTH
    const index = pointAtFraction((viewX - PAD_X) / (WIDTH - 2 * PAD_X), series.ids.length)
    // Dragging crosses the same point many times; only act when it changes.
    if (index === lastSelected.current) return
    lastSelected.current = index
    onSelectNode(series.ids[index])
  }

  return (
    <svg
      className={`eval-graph eval-graph-${variant}`}
      viewBox={`0 0 ${WIDTH} ${height}`}
      role="img"
      aria-label="Evaluation graph — click or drag to jump to a move"
      onPointerDown={(event) => {
        lastSelected.current = null
        select(event)
        // Keep receiving moves if the drag leaves the graph. Best-effort: the
        // jump above must work even where capture isn't available.
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId)
        } catch {
          /* no active pointer to capture */
        }
      }}
      onPointerMove={(event) => {
        if (event.buttons & 1) select(event)
      }}
      onPointerUp={() => {
        lastSelected.current = null
      }}
    >
      <defs>
        <clipPath id={`eval-graph-clip-${variant}`}>
          <rect width={WIDTH} height={height} rx="6" />
        </clipPath>
      </defs>
      <g clipPath={`url(#eval-graph-clip-${variant})`}>
        <rect className="eval-graph-black" width={WIDTH} height={height} />
        <path className="eval-graph-white" d={area} />
        <line className="eval-graph-even" x1="0" x2={WIDTH} y1={height / 2} y2={height / 2} />
      </g>

      {series.tags.map((tag, i) => {
        const pct = series.pcts[i]
        if (i === 0 || pct === null || !tag || !DOT_TAGS.has(tag)) return null
        // Point i is ply i - 1; White moves on even plies.
        if (playerColor && ((i - 1) % 2 === 0) !== (playerColor === 'white')) return null
        return (
          <circle
            key={series.ids[i]}
            className="eval-graph-dot"
            cx={x(i)}
            cy={clampY(y(pct))}
            r={radius}
            style={{ fill: `var(--color-tag-${tag})` }}
          />
        )
      })}

      <line className="eval-graph-marker" x1={x(here)} x2={x(here)} y1="0" y2={height} />
      {herePct !== null && (
        <circle className="eval-graph-here" cx={x(here)} cy={clampY(y(herePct))} r={radius + 1} />
      )}
    </svg>
  )
}
