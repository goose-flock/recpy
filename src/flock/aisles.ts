// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Recpy's aisle (and shelf) to Pantri's aisle key. Pure. */
import type { PantriAisle } from '@goose/flock-events'
import type { Aisle } from '../lib/foods'

const PLAIN: Record<Exclude<Aisle, 'Pantry'>, PantriAisle> = {
  Produce: 'produce',
  'Dairy & Eggs': 'dairy_eggs',
  'Meat & Seafood': 'meat_seafood',
  Frozen: 'frozen',
  Bakery: 'bakery',
  Beverages: 'beverages',
  Snacks: 'snacks',
  Other: 'other',
}

/** Pantry splits by shelf: spices and sauces, and baking, have their own Pantri aisles. */
export function pantriAisle(aisle: Aisle, shelf: string | null | undefined): PantriAisle {
  if (aisle !== 'Pantry') return PLAIN[aisle]
  if (shelf === 'spices' || shelf === 'sauces') return 'spices_sauces'
  if (shelf === 'baking') return 'baking'
  return 'pantry'
}
