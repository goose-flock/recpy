// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { PANTRI_AISLES } from '@goose/flock-events'
import type { Aisle } from '../../lib/foods'
import { pantriAisle } from '../aisles'

describe('pantriAisle', () => {
  const cases: Array<[Aisle, string]> = [
    ['Produce', 'produce'], ['Dairy & Eggs', 'dairy_eggs'], ['Meat & Seafood', 'meat_seafood'], ['Frozen', 'frozen'],
    ['Bakery', 'bakery'], ['Beverages', 'beverages'], ['Snacks', 'snacks'], ['Other', 'other'], ['Pantry', 'pantry'],
  ]
  it.each(cases)('maps %s to %s', (aisle, key) => {
    expect(pantriAisle(aisle, null)).toBe(key)
    expect(PANTRI_AISLES).toContain(key)
  })
  it('splits the Pantry by shelf', () => {
    expect(pantriAisle('Pantry', 'spices')).toBe('spices_sauces')
    expect(pantriAisle('Pantry', 'sauces')).toBe('spices_sauces')
    expect(pantriAisle('Pantry', 'baking')).toBe('baking')
    expect(pantriAisle('Pantry', 'oils')).toBe('pantry')
  })
  it('ignores the shelf outside the Pantry', () => {
    expect(pantriAisle('Produce', 'spices')).toBe('produce')
  })
})
