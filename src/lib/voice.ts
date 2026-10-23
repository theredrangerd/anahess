// src/lib/voice.ts
// Coaching text is stored once, per move, but read from either side of the
// board: the same sentence is "your knight" on the player's own move and
// "their knight" on the opponent's. Stored text marks who it means with
// these placeholders, resolved when it's shown.

const FROM_MOVER: Record<string, [mine: string, theirs: string]> = {
  '{my}': ['your', 'their'],
  '{opp}': ['your opponent', 'you'],
  '{Opp}': ['Your opponent', 'You'],
  '{me}': ['you', 'they'],
  '{meo}': ['you', 'them'],
}

/**
 * Resolves the placeholders for a viewer who is, or isn't, the side that
 * made the move. Text with no placeholders (older saved games) is returned
 * unchanged.
 */
export function speak(text: string, viewerMadeTheMove: boolean): string {
  return text.replace(/\{(?:my|opp|Opp|me|meo)\}/g, (token) => FROM_MOVER[token][viewerMadeTheMove ? 0 : 1])
}
