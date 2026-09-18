import { describe, it, expect } from 'vitest'
import { formatTimeControl } from './timeControl'

describe('formatTimeControl', () => {
  it('formats a plain seconds value as minutes', () => {
    expect(formatTimeControl('600')).toEqual({ icon: '⏱', label: '10 min', shortLabel: '10 | 0' })
  })

  it('formats a sub-minute value in seconds', () => {
    expect(formatTimeControl('30')).toEqual({ icon: '⏱', label: '30 sec', shortLabel: '0.5 | 0' })
  })

  it('formats a value with increment', () => {
    expect(formatTimeControl('180+2')).toEqual({ icon: '⏱', label: '3 min + 2s', shortLabel: '3 | 2' })
  })

  it('formats a daily (correspondence) time control in days', () => {
    expect(formatTimeControl('1/86400')).toEqual({ icon: '📅', label: '1 day', shortLabel: '1 day' })
  })

  it('pluralizes multi-day daily time controls', () => {
    expect(formatTimeControl('1/259200')).toEqual({ icon: '📅', label: '3 days', shortLabel: '3 days' })
  })

  it('falls back to the raw string for an unrecognized format', () => {
    expect(formatTimeControl('garbage')).toEqual({ icon: '⏱', label: 'garbage', shortLabel: 'garbage' })
  })
})
