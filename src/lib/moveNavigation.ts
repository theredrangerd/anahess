// src/lib/moveNavigation.ts
// Pure helpers for arrow-key move navigation, kept separate from the
// keydown-listener wiring in App.tsx so the logic itself is unit-testable.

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
 * Given a keyboard event's `key`, returns the new ply to navigate to, or
 * null if the key isn't one we handle. `currentPly` and `maxPly` use the
 * same "plies shown" convention as App's currentPly state (0 = starting
 * position).
 */
export function nextPlyForKey(key: string, currentPly: number, maxPly: number): number | null {
  if (key === 'ArrowRight') return Math.min(maxPly, currentPly + 1)
  if (key === 'ArrowLeft') return Math.max(0, currentPly - 1)
  return null
}
