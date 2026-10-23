import { describe, it, expect } from 'vitest'
import { analysisDepthFor } from './mobile'

describe('analysisDepthFor', () => {
  it('returns 16 for desktop', () => {
    expect(analysisDepthFor(false)).toBe(16)
  })

  it('returns 8 for mobile', () => {
    expect(analysisDepthFor(true)).toBe(8)
  })
})
