// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Macros per serving for the Recpy -> Nibbl handoff, with an honest uncertainty.
 *
 * Two sources, in order of trust:
 *  1. 'declared': the page or the user wrote nutrition on the recipe. We pass it on
 *     but a site's number is only as good as its method, so it still carries a +-15%.
 *  2. 'ingredients': summed from the food table (src/lib/foods.ts). Built from
 *     rough per-100 g figures, volume and count conversions, no cooking losses, and a
 *     yield ("serves 4") that is itself a guess. Coverage is how many ingredient lines
 *     the estimate could actually price; the less covered, the wider the range.
 *
 * Nibbl must show the range, never a bare number, and must not pre-fill when
 * confidence is 'none'.
 */
import { toGrams } from '../lib/bridge'
import { findFood, isStaple } from '../lib/foods'
import type { DeclaredNutrition } from '../import/types'

export interface MacroIngredient {
  item: string
  itemKey: string
  quantity: number | null
  quantityMax?: number | null
  unit: string | null
  /** Size of one can / jar / pack, so "2 cans" of "400 g" counts as 800 g. */
  package?: { quantity: number; unit: string } | null
  optional: boolean
}

export interface MacroRecipe {
  id: string
  title: string
  servings: number
  servingsMax?: number | null
  ingredients: MacroIngredient[]
  nutrition: DeclaredNutrition | null
}

export interface Macros {
  kcal: number
  proteinG: number
  carbG: number
  fatG: number
}

export type MacroBasis = 'declared' | 'ingredients' | 'none'
export type Confidence = 'good' | 'fair' | 'poor' | 'none'

export interface MacroUncertainty {
  basis: MacroBasis
  confidence: Confidence
  /** Half-width of the plausible range as a fraction of kcal (0.2 = +-20%). */
  relativeError: number
  kcalLow: number
  kcalHigh: number
  /** Share of ingredient lines the estimate is built from, 0..1 (1 for declared). */
  coverage: number
  /** Lines we could not price. */
  unmatched: string[]
  notes: string[]
}

export interface MacroEstimate {
  recipeId: string
  /** What one serving of the recipe holds. */
  perServing: Macros
  /** Scaled to the portion eaten (servingsEaten x perServing). */
  portion: Macros
  servingsEaten: number
  uncertainty: MacroUncertainty
}

const round = (n: number): number => Math.round(n)
const round1 = (n: number): number => Math.round(n * 10) / 10

const NOTES_ALWAYS = ['Per-100 g values are approximate and ignore cooking losses and oil absorbed in the pan.']

export function estimateMacros(recipe: MacroRecipe, servingsEaten = 1): MacroEstimate {
  const notes: string[] = []
  let per: Macros
  let basis: MacroBasis
  let coverage = 1
  let unmatched: string[] = []
  let rel: number

  const d = recipe.nutrition
  if (d && d.kcal !== null && d.kcal > 0) {
    basis = 'declared'
    per = { kcal: d.kcal, proteinG: d.proteinG ?? 0, carbG: d.carbG ?? 0, fatG: d.fatG ?? 0 }
    rel = 0.15
    notes.push('Nutrition is as written on the recipe; we cannot check how it was calculated.')
    const have = d.proteinG !== null && d.carbG !== null && d.fatG !== null
    if (have) {
      const fromMacros = 4 * per.proteinG + 4 * per.carbG + 9 * per.fatG
      if (Math.abs(fromMacros - per.kcal) / per.kcal > 0.25) {
        rel = 0.3
        notes.push('The declared calories and macros do not add up, so the range is wider.')
      }
    } else notes.push('The recipe lists calories without all three macros.')
  } else {
    basis = 'ingredients'
    let kcal = 0, p = 0, c = 0, f = 0
    let counted = 0
    let considered = 0
    const miss: string[] = []
    for (const ing of recipe.ingredients) {
      if (ing.optional) continue
      const trivial = ing.quantity === null || isStaple(ing.item || ing.itemKey)
      const food = findFood(ing.itemKey)
      const q = ing.quantity === null ? null : ing.quantityMax != null ? (ing.quantity + ing.quantityMax) / 2 : ing.quantity
      let grams = q === null ? null : toGrams(ing.itemKey, q, ing.unit)
      if (grams === null && q !== null && ing.package) {
        const one = toGrams(ing.itemKey, ing.package.quantity, ing.package.unit)
        if (one !== null) grams = one * q
      }
      if (food?.per100g && grams !== null) {
        const k = grams / 100
        kcal += food.per100g.kcal * k
        p += food.per100g.proteinG * k
        c += food.per100g.carbG * k
        f += food.per100g.fatG * k
        counted++
        considered++
      } else if (!trivial) {
        considered++
        miss.push(ing.item || ing.itemKey)
      } else if (food?.per100g && q === null) {
        // "salt to taste", "oil for frying": contributes nothing we can measure; oil is the one that matters
        if (/oil|butter/.test(ing.itemKey)) notes.push(`"${ing.item}" has no amount; fat from it is not counted.`)
      }
    }
    coverage = considered === 0 ? 0 : counted / considered
    unmatched = miss
    // yield: a range like "serves 4-6" makes the per-serving figure a range too
    const lo = recipe.servings > 0 ? recipe.servings : 1
    const hi = recipe.servingsMax && recipe.servingsMax > lo ? recipe.servingsMax : lo
    const mid = (lo + hi) / 2
    per = { kcal: kcal / mid, proteinG: p / mid, carbG: c / mid, fatG: f / mid }
    const yieldSpread = hi > lo ? (hi - lo) / (hi + lo) : 0
    if (hi > lo) notes.push(`Serves ${lo}-${hi}: the serving size is a guess.`)
    if (!(recipe.servings > 0)) notes.push('The recipe has no yield; assumed 1 serving.')
    notes.push(...NOTES_ALWAYS)
    rel = 0.2 + (1 - coverage) * 0.6 + yieldSpread
    if (miss.length) notes.push(`Not counted: ${miss.slice(0, 5).join(', ')}${miss.length > 5 ? ` and ${miss.length - 5} more` : ''}.`)
    if (counted === 0) basis = 'none'
  }

  rel = Math.min(1, Math.round(rel * 100) / 100)
  let confidence: Confidence = rel <= 0.2 ? 'good' : rel <= 0.35 ? 'fair' : rel <= 0.6 ? 'poor' : 'none'
  if (basis === 'ingredients' && coverage < 0.5) confidence = 'none'
  if (basis === 'none') confidence = 'none'

  const perServing: Macros = { kcal: round(per.kcal), proteinG: round1(per.proteinG), carbG: round1(per.carbG), fatG: round1(per.fatG) }
  const portion: Macros = {
    kcal: round(per.kcal * servingsEaten), proteinG: round1(per.proteinG * servingsEaten),
    carbG: round1(per.carbG * servingsEaten), fatG: round1(per.fatG * servingsEaten),
  }
  return {
    recipeId: recipe.id, perServing, portion, servingsEaten,
    uncertainty: {
      basis, confidence, relativeError: rel,
      kcalLow: round(portion.kcal * (1 - rel)), kcalHigh: round(portion.kcal * (1 + rel)),
      coverage: Math.round(coverage * 100) / 100, unmatched, notes,
    },
  }
}
