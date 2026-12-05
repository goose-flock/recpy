// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** What the Week sheet reads from the repositories beyond the model: the shopping text for chosen days. */
import type { Repos } from '../../data/repo'
import { alternativesFor } from '../../plan/planner'
import { projectShoppingList, type PlannedMeal, type ShoppingProjection } from '../../plan/shopping'
import { toRankRecipe, toStock } from '../../plan/service'

/**
 * The shopping projection for the planned dinners on `days` only (today and the days after it), in the user's shopping units.
 * Same inputs as `shoppingForWeek`, filtered by day; it never saves a list.
 */
export async function shoppingForDays(repos: Repos, weekStart: string, days: readonly string[], today: string): Promise<ShoppingProjection> {
  const settings = await repos.profile.getSettings()
  const plan = await repos.plans.getWeek(weekStart)
  const meals: PlannedMeal[] = []
  for (const e of plan?.entries ?? []) {
    if (e.status !== 'planned' || !e.recipeId || !days.includes(e.day)) continue
    const recipe = await repos.recipes.get(e.recipeId)
    if (!recipe) continue
    meals.push({ entryId: e.id, day: e.day, servings: e.servings, recipe: { id: recipe.id, title: recipe.title, servings: recipe.servings, ingredients: recipe.ingredients } })
  }
  const pantry = (await repos.pantry.list()).map(toStock)
  return projectShoppingList(meals, pantry, {
    unitSystem: settings.unitSystem, assumeStaples: settings.assumeStaples, today, aisleOverrides: await repos.profile.aisleOverrides(),
  })
}

export interface Suggestion {
  recipeId: string
  title: string
  /** The first reason, plain words ("Uses your chicken"); null when there is none. */
  reason: string | null
}

/** Tonight's top picks for one day (`alternativesFor`), best first, never the recipe already there. */
export async function suggestionsFor(
  repos: Repos,
  opts: { weekStart: string; day: string; today: string; now: number; currentRecipeId?: string | null; limit?: number },
): Promise<Suggestion[]> {
  const settings = await repos.profile.getSettings()
  const profile = await repos.profile.getProfile()
  const plan = await repos.plans.getWeek(opts.weekStart)
  const recipes = (await repos.recipes.all()).filter((r) => r.wouldCookAgain !== false).map(toRankRecipe)
  const stock = (await repos.pantry.list()).map(toStock)
  const fixed = (plan?.entries ?? []).filter((e) => e.day !== opts.day).map((e) => ({ day: e.day, slot: e.slot, recipeId: e.recipeId }))
  const scored = alternativesFor({
    recipes, servings: settings.defaultServings, profile, stock, today: opts.today, now: opts.now, fixed,
    day: opts.day, currentRecipeId: opts.currentRecipeId ?? null, limit: opts.limit ?? 3,
  })
  return scored.filter((s) => !s.excluded).slice(0, opts.limit ?? 3).map((s) => ({ recipeId: s.recipe.id, title: s.recipe.title, reason: s.reasons[0] ?? null }))
}

/** Minutes a cooked dinner took, by entry id, from the cook session each cooked entry points at. */
export async function cookedMinutesFor(repos: Repos, plan: { entries: ReadonlyArray<{ id: string; status: string; cookSessionId: string | null }> } | null): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  for (const e of plan?.entries ?? []) {
    if (e.status !== 'cooked' || !e.cookSessionId) continue
    const s = await repos.cook.get(e.cookSessionId)
    if (s?.completedAt) out[e.id] = Math.max(1, Math.round((s.completedAt - s.startedAt) / 60000))
  }
  return out
}
