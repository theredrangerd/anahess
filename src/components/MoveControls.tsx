// src/components/MoveControls.tsx
import { useEffect, useState, type ReactNode } from 'react'
import type { GameTree } from '../types'
import { lastDescendant } from '../lib/moveNavigation'
import { IconFirst, IconLast, IconNext, IconPause, IconPlay, IconPrev } from './icons'

// Chess.com-style auto-play delay between moves.
const PLAY_INTERVAL_MS = 800

interface MoveControlsProps {
  tree: GameTree
  currentNodeId: string
  onSelectNode: (nodeId: string) => void
  /** Extra rail controls (e.g. the sound toggle), set off after a divider. */
  trailing?: ReactNode
}

/**
 * Clickable alternative to arrow-key move navigation: jump-to-start/end,
 * single-step back/forward, and a Play button that auto-advances through
 * the current line (mainline, or whichever variation `currentNodeId` is
 * on) until paused or the end is reached.
 */
export function MoveControls({ tree, currentNodeId, onSelectNode, trailing }: MoveControlsProps) {
  const [playing, setPlaying] = useState(false)
  const node = tree.nodes[currentNodeId]
  const atStart = node.parentId === null
  const atEnd = node.childIds.length === 0

  // Ticks playback forward one move at a time; stops itself once the line
  // runs out, so a game that ends mid-play doesn't leave Play "stuck on".
  useEffect(() => {
    if (!playing) return
    if (atEnd) {
      setPlaying(false)
      return
    }
    const timer = setTimeout(() => onSelectNode(node.childIds[0]), PLAY_INTERVAL_MS)
    return () => clearTimeout(timer)
  }, [playing, atEnd, node, onSelectNode])

  function stepBack() {
    setPlaying(false)
    if (node.parentId) onSelectNode(node.parentId)
  }

  function stepForward() {
    setPlaying(false)
    if (node.childIds[0]) onSelectNode(node.childIds[0])
  }

  function jumpToStart() {
    setPlaying(false)
    onSelectNode(tree.rootId)
  }

  function jumpToEnd() {
    setPlaying(false)
    onSelectNode(lastDescendant(tree, currentNodeId))
  }

  return (
    <div className="move-controls" role="toolbar" aria-label="Move navigation">
      <button onClick={jumpToStart} disabled={atStart} aria-label="Jump to start" title="Jump to start">
        <IconFirst />
      </button>
      <button onClick={stepBack} disabled={atStart} aria-label="Step back" title="Step back (←)">
        <IconPrev />
      </button>
      <button
        className="move-controls-play"
        onClick={() => setPlaying((p) => !p)}
        disabled={atEnd && !playing}
        aria-label={playing ? 'Pause' : 'Play'}
        title={playing ? 'Pause' : 'Play'}
      >
        {playing ? <IconPause /> : <IconPlay />}
      </button>
      <button onClick={stepForward} disabled={atEnd} aria-label="Step forward" title="Step forward (→)">
        <IconNext />
      </button>
      <button onClick={jumpToEnd} disabled={atEnd} aria-label="Jump to end" title="Jump to end">
        <IconLast />
      </button>
      {trailing && (
        <>
          <span className="move-controls-divider" aria-hidden="true" />
          {trailing}
        </>
      )}
    </div>
  )
}
