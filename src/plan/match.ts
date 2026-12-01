// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Ingredient matching: what a recipe needs against what is in the fridge.
 * Each ingredient comes out as have / maybe / missing, quantity-aware and keyed on
 * the same normalised item keys the shopping list uses. `cookableWith` is the
 * "recipes I can cook with what I have" filter.
 */
import { toGrams } from '../lib/bridge'
import { isStaple } from '../lib/foods'
import { singularize } from '../lib/item'

export interface MatchIngredient {
  itemKey: string
  item: string
  quantity: number | null
  quantityMax?: number | null
  unit: string | null
  optional: boolean
}

export interface MatchRecipe {
  id: string
  title: string
  servings: number
  ingredients: MatchIngredient[]
}

export interface StockItem {
  itemKey: string
  name: string
  quantity: number | null
  unit: string | null
  expiresOn?: string | null
  useSoon?: boolean
}

export type MatchStatus = 'have' | 'partial' | 'maybe' | 'missing' | 'staple'

export interface IngredientMatch {
  ingredient: MatchIngredient
  status: MatchStatus
  /** The stock item that matched. */
  stock: StockItem | null
}

export interface RecipeMatch {
  recipeId: string
  matches: IngredientMatch[]
  /** Share of the required (non-optional, non-staple) ingredients that are fully there, 0..1. */
  coverage: number
  /** Required ingredients that are missing outright. */
  missing: MatchIngredient[]
  /** Stock flagged use-soon or expiring that this recipe would use. */
  usesSoon: StockItem[]
}

export interface MatchOptions {
  /** Count salt, water, ice and pantry oil as present. Default true. */
  assumeStaples?: boolean
  /** Scale the recipe to this many servings when checking amounts. Default: as written. */
  servings?: number
  /** Today (YYYY-MM-DD): expired stock does not count and expiring stock counts as "use soon". */
  today?: string
  /** Days ahead that count as "expiring". Default 3. */
  soonDays?: number
}

const STOP = new Set(['and', 'or', 'with', 'of', 'the', 'a', 'in', 'for', 'to', 'fresh', 'dried', 'large', 'small', 'medium'])

function tokens(key: string): string[] {
  return key.split(/\s+/).map(singularize).filter((t) => t.length >= 3 && !STOP.has(t))
}

function plusDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) + n * 86_400_000).toISOString().slice(0, 10)
}

export function matchRecipe(recipe: MatchRecipe, stock: StockItem[], opts: MatchOptions = {}): RecipeMatch {
  const assumeStaples = opts.assumeStaples ?? true
  const factor = opts.servings && recipe.servings > 0 ? opts.servings / recipe.servings : 1
  const soonCutoff = opts.today ? plusDays(opts.today, opts.soonDays ?? 3) : null
  const live = stock.filter((s) => !(opts.today && s.expiresOn && s.expiresOn < opts.today))
  const byKey = new Map<string, StockItem[]>()
  for (const s of live) byKey.set(s.itemKey, [...(byKey.get(s.itemKey) ?? []), s])

  const matches: IngredientMatch[] = []
  const soon = new Map<string, StockItem>()
  const flagSoon = (s: StockItem) => {
    if (s.useSoon || (soonCutoff && s.expiresOn && s.expiresOn <= soonCutoff)) soon.set(s.itemKey + (s.name ?? ''), s)
  }

  for (const ing of recipe.ingredients) {
    if (assumeStaples && isStaple(ing.item || ing.itemKey)) {
      matches.push({ ingredient: ing, status: 'staple', stock: null })
      continue
    }
    const exact = byKey.get(ing.itemKey)
    if (exact?.length) {
      const need = ing.quantity === null ? null : (ing.quantityMax ?? ing.quantity) * factor
      let status: MatchStatus = 'have'
      if (need !== null) {
        const needG = toGrams(ing.itemKey, need, ing.unit)
        const haveKnown = exact.every((s) => s.quantity !== null)
        if (haveKnown && needG !== null) {
          let haveG = 0
          let ok = true
          for (const s of exact) {
            const g = toGrams(ing.itemKey, s.quantity ?? 0, s.unit)
            if (g === null) ok = false
            else haveG += g
          }
          if (ok && haveG < needG * 0.9) status = 'partial'
        } else if (haveKnown && ing.unit === exact[0].unit && ing.unit !== undefined) {
          const haveQ = exact.reduce((a, s) => a + (s.quantity ?? 0), 0)
          if (haveQ < need * 0.9) status = 'partial'
        }
      }
      matches.push({ ingredient: ing, status, stock: exact[0] })
      exact.forEach(flagSoon)
      continue
    }
    // token overlap: "chicken thigh" vs "chicken breast" is a maybe, "olive oil" vs "oil" too
    const want = tokens(ing.itemKey)
    let best: { s: StockItem; overlap: number } | null = null
    for (const s of live) {
      const have = new Set(tokens(s.itemKey))
      const overlap = want.filter((t) => have.has(t)).length
      if (overlap > 0 && (!best || overlap > best.overlap)) best = { s, overlap }
    }
    if (best && want.length > 0) {
      const full = best.overlap === want.length
      matches.push({ ingredient: ing, status: full ? 'have' : 'maybe', stock: best.s })
      flagSoon(best.s)
    } else matches.push({ ingredient: ing, status: 'missing', stock: null })
  }

  const required = matches.filter((m) => !m.ingredient.optional && m.status !== 'staple')
  const there = required.filter((m) => m.status === 'have').length
  return {
    recipeId: recipe.id,
    matches,
    coverage: required.length === 0 ? 1 : there / required.length,
    missing: required.filter((m) => m.status === 'missing').map((m) => m.ingredient),
    usesSoon: [...soon.values()],
  }
}

export interface RankedMatch extends RecipeMatch {
  recipe: MatchRecipe
}

/** "What can I cook with what I have": recipes at or above `minCoverage`, best first (default 0.6). */
export function cookableWith(recipes: MatchRecipe[], stock: StockItem[], opts: MatchOptions & { minCoverage?: number } = {}): RankedMatch[] {
  const min = opts.minCoverage ?? 0.6
  return recipes
    .map((recipe) => ({ recipe, ...matchRecipe(recipe, stock, opts) }))
    .filter((m) => m.coverage >= min)
    .sort((a, b) => b.coverage - a.coverage || b.usesSoon.length - a.usesSoon.length || a.missing.length - b.missing.length || a.recipe.title.localeCompare(b.recipe.title))
}
