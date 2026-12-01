// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { paprikaSaveLabel, paprikaSummary } from '../paprikaSummary'

describe('paprikaSummary', () => {
  it('says all three counts', () => {
    expect(paprikaSummary({ recipes: 23, already: 2, unreadable: 1 })).toBe('23 recipes · 2 already here · 1 couldn’t be read')
  })
  it('leaves out what is zero, and says one recipe', () => {
    expect(paprikaSummary({ recipes: 1, already: 0, unreadable: 0 })).toBe('1 recipe')
    expect(paprikaSummary({ recipes: 5, already: 0, unreadable: 2 })).toBe('5 recipes · 2 couldn’t be read')
  })
  it('names the slab result', () => {
    expect(paprikaSaveLabel(21)).toBe('21 recipes')
    expect(paprikaSaveLabel(1)).toBe('1 recipe')
  })
})
