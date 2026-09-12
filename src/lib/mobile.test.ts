import { describe, it, expect } from 'vitest'
import { analysisDepthFor } from './mobile'

describe('analysisDepthFor', () => {
  it('returns 12 for desktop', () => {
    expect(analysisDepthFor(false)).toBe(12)
  })

  it('returns 8 for mobile', () => {
    expect(analysisDepthFor(true)).toBe(8)
  })
})
