import { describe, it, expect } from 'vitest'
import { isEditableTarget, nextPlyForKey } from './moveNavigation'

describe('nextPlyForKey', () => {
  it('moves forward one ply on ArrowRight', () => {
    expect(nextPlyForKey('ArrowRight', 2, 10)).toBe(3)
  })

  it('moves backward one ply on ArrowLeft', () => {
    expect(nextPlyForKey('ArrowLeft', 2, 10)).toBe(1)
  })

  it('clamps at the last ply on ArrowRight', () => {
    expect(nextPlyForKey('ArrowRight', 10, 10)).toBe(10)
  })

  it('clamps at the starting position on ArrowLeft', () => {
    expect(nextPlyForKey('ArrowLeft', 0, 10)).toBe(0)
  })

  it('returns null for keys other than the arrow keys', () => {
    expect(nextPlyForKey('ArrowUp', 2, 10)).toBeNull()
    expect(nextPlyForKey('a', 2, 10)).toBeNull()
  })
})

describe('isEditableTarget', () => {
  it('returns true for an input element', () => {
    expect(isEditableTarget(document.createElement('input'))).toBe(true)
  })

  it('returns true for a textarea element', () => {
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true)
  })

  it('returns true for a contenteditable element', () => {
    const div = document.createElement('div')
    div.setAttribute('contenteditable', 'true')
    expect(isEditableTarget(div)).toBe(true)
  })

  it('returns false for a plain element', () => {
    expect(isEditableTarget(document.createElement('div'))).toBe(false)
  })

  it('returns false for null', () => {
    expect(isEditableTarget(null)).toBe(false)
  })
})
