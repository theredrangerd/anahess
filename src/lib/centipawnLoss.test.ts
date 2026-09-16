import { describe, it, expect } from 'vitest'
import { centipawnLoss } from './centipawnLoss'

describe('centipawnLoss', () => {
  it("is positive when White's move makes the eval worse for White", () => {
    expect(centipawnLoss(20, -80, true)).toBe(100)
  })

  it("is negative when White's move improves the eval", () => {
    expect(centipawnLoss(20, 120, true)).toBe(-100)
  })

  it("is positive when Black's move makes the eval better for White (worse for Black)", () => {
    expect(centipawnLoss(20, 120, false)).toBe(100)
  })

  it("is negative when Black's move makes the eval worse for White (better for Black)", () => {
    expect(centipawnLoss(20, -80, false)).toBe(-100)
  })
})
