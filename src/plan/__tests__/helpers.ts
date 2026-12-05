// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { parseIngredientLines } from '../../import/ingredient-line'
import type { MacroRecipe } from '../macros'
import type { RankRecipe } from '../rank'
import type { PlannedRecipe } from '../shopping'
import type { DeclaredNutrition } from '../../import/types'

export function ingredientsOf(lines: string[]) {
  return lines.flatMap((l) => parseIngredientLines(l)).map((p) => ({
    quantity: p.quantity, quantityMax: p.quantityMax, unit: p.unit, item: p.item, itemKey: p.itemKey, optional: p.optional, note: p.note, prep: p.prep, package: p.package, raw: p.raw,
  }))
}

export function planned(id: string, title: string, servings: number, lines: string[]): PlannedRecipe {
  return { id, title, servings, ingredients: ingredientsOf(lines) }
}

export function rankRecipe(id: string, title: string, lines: string[], extra: Partial<RankRecipe> = {}): RankRecipe {
  return {
    id, title, servings: 4, cuisine: null, tags: [], totalSec: 1800, favorite: false, rating: null, wouldCookAgain: null, lastCookedAt: null, cookCount: 0,
    ingredients: ingredientsOf(lines), ...extra,
  }
}

export function macroRecipe(id: string, servings: number, lines: string[], nutrition: DeclaredNutrition | null = null, servingsMax: number | null = null): MacroRecipe {
  return { id, title: id, servings, servingsMax, ingredients: ingredientsOf(lines), nutrition }
}

export const NOW = Date.UTC(2026, 10, 6, 12)
export const TODAY = '2026-11-06'
export const DAY = 86_400_000
