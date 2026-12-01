// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { addChip, removeChip } from '../chips'

describe('chips', () => {
  it('adds words, comma separated, lower-cased, without duplicates or blanks', () => {
    expect(addChip([], 'Peanuts, shellfish,, ')).toEqual(['peanuts', 'shellfish'])
    expect(addChip(['peanuts'], 'PEANUTS, soy')).toEqual(['peanuts', 'soy'])
    expect(addChip(['a'], '   ')).toEqual(['a'])
  })
  it('removes one word', () => {
    expect(removeChip(['peanuts', 'soy'], 'peanuts')).toEqual(['soy'])
  })
})
