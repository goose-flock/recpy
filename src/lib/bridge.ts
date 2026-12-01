// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Convert between mass, volume and counts for foods in the table (density, piece weights). */
import { findFood } from './foods'
import { unitById } from './units'

/** Grams for an amount of an item in a unit, or null when we cannot know. */
export function toGrams(itemKey: string, quantity: number, unit: string | null): number | null {
  const u = unitById(unit)
  if (u?.dim === 'mass') return quantity * u.factor
  const food = findFood(itemKey)
  if (u?.dim === 'volume') {
    return food?.density ? quantity * u.factor * food.density : null
  }
  if (!u || u.dim === 'count') {
    const key = unit ?? 'piece'
    const g = food?.pieces?.[key]
    if (g !== undefined) return quantity * g * (u?.factor && u.factor !== 1 ? u.factor : 1)
    return null
  }
  return null
}

/** Inverse of toGrams. Null when the food has no density / piece weight for the target. */
export function fromGrams(itemKey: string, grams: number, unit: string | null): number | null {
  const u = unitById(unit)
  if (u?.dim === 'mass') return grams / u.factor
  const food = findFood(itemKey)
  if (u?.dim === 'volume') return food?.density ? grams / food.density / u.factor : null
  if (!u || u.dim === 'count') {
    const g = food?.pieces?.[unit ?? 'piece']
    return g ? grams / g : null
  }
  return null
}

/** Can this item's count unit be turned into grams? */
export const hasPieceWeight = (itemKey: string, unit: string | null): boolean => findFood(itemKey)?.pieces?.[unit ?? 'piece'] !== undefined
