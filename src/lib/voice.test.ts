import { describe, it, expect } from 'vitest'
import { speak } from './voice'

describe('speak', () => {
  const text = '{Opp} can take {my} knight, and {me} come out behind. It moves {my} bishop away from {meo}.'

  it("uses the mover's voice for the mover", () => {
    expect(speak(text, true)).toBe('Your opponent can take your knight, and you come out behind. It moves your bishop away from you.')
  })

  it("flips to the opponent's point of view for the other side", () => {
    expect(speak(text, false)).toBe('You can take their knight, and they come out behind. It moves their bishop away from them.')
  })

  it('leaves text without placeholders alone', () => {
    expect(speak('A solid, reasonable move.', false)).toBe('A solid, reasonable move.')
    expect(speak('That cost your knight.', false)).toBe('That cost your knight.')
  })
})
