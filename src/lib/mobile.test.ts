import { describe, it, expect } from 'vitest'
import { analysisDepthFor, previewDepthFor, enginePoolSizeFor } from './mobile'

describe('analysisDepthFor', () => {
  it('returns 16 for desktop', () => {
    expect(analysisDepthFor(false)).toBe(16)
  })

  it('returns 8 for mobile', () => {
    expect(analysisDepthFor(true)).toBe(8)
  })
})

describe('previewDepthFor', () => {
  it('returns 10 for desktop and 6 for mobile', () => {
    expect(previewDepthFor(false)).toBe(10)
    expect(previewDepthFor(true)).toBe(6)
  })

  it('stays shallower than the full analysis depth', () => {
    expect(previewDepthFor(false)).toBeLessThan(analysisDepthFor(false))
    expect(previewDepthFor(true)).toBeLessThan(analysisDepthFor(true))
  })
})

describe('enginePoolSizeFor', () => {
  it('leaves one core free, capped at 4 workers on desktop', () => {
    expect(enginePoolSizeFor(false, 2)).toBe(1)
    expect(enginePoolSizeFor(false, 4)).toBe(3)
    expect(enginePoolSizeFor(false, 16)).toBe(4)
  })

  it('caps at 2 workers on mobile', () => {
    expect(enginePoolSizeFor(true, 8)).toBe(2)
    expect(enginePoolSizeFor(true, 2)).toBe(1)
  })

  it('always runs at least one worker', () => {
    expect(enginePoolSizeFor(false, 1)).toBe(1)
    expect(enginePoolSizeFor(false, 0)).toBe(1)
    expect(enginePoolSizeFor(false, undefined)).toBe(1)
  })
})
