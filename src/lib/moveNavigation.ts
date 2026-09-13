// src/lib/moveNavigation.ts
// Pure helpers for arrow-key move navigation, kept separate from the
// keydown-listener wiring in App.tsx so the logic itself is unit-testable.
import type { GameTree } from '../types'

/**
 * True when `target` is something the user is typing into, so a global
 * arrow-key listener should back off and let the browser handle the key
 * normally (e.g. moving the cursor in the username field).
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable || target.getAttribute('contenteditable') === 'true'
}

/**
 * Follows `childIds[0]` from `nodeId` all the way to the end of the line
 * (a leaf has no children, so it's returned as-is). Used for "jump to end"
 * navigation — from a node inside a variation, this stays on that
 * variation rather than snapping back to the mainline, since childIds[0]
 * is whichever child was created first, wherever `nodeId` itself sits.
 */
export function lastDescendant(tree: GameTree, nodeId: string): string {
  let current = nodeId
  for (;;) {
    const nextId = tree.nodes[current].childIds[0]
    if (!nextId) return current
    current = nextId
  }
}

/**
 * Given a keyboard event's `key`, returns the node id to navigate to, or
 * null if the key isn't one we handle. `ArrowRight` descends via the
 * current node's first child (stays put if there isn't one); `ArrowLeft`
 * goes to the parent (stays put at the root). `ArrowUp` jumps to the
 * root (start of game); `ArrowDown` jumps to the end of the current line
 * via `lastDescendant`.
 *
 * Known limitation: if the current node is a branch point, "first child"
 * is always whichever child was created earliest — the mainline
 * continuation, unless a variation reuses an even earlier slot. Arrowing
 * back out of a variation and then forward again lands on the mainline,
 * not back inside that variation; click the variation's move in the move
 * list to jump straight back into it.
 */
export function nextNodeForKey(key: string, tree: GameTree, currentNodeId: string): string | null {
  const node = tree.nodes[currentNodeId]
  if (key === 'ArrowRight') return node.childIds[0] ?? currentNodeId
  if (key === 'ArrowLeft') return node.parentId ?? currentNodeId
  if (key === 'ArrowUp') return tree.rootId
  if (key === 'ArrowDown') return lastDescendant(tree, currentNodeId)
  return null
}
