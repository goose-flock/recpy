// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Glue between the repositories and the pure planning code: what the screens call.
 * Everything here reads from the database, calls a pure function, and writes back.
 */
import type { Repos } from '../data/repo'
import type { Recipe, PantryItem } from '../data/types'
import { addDays, weekDays, weekStartOf } from './dates'
import { buildNibblMealEvent, buildPantriListEvent, type NibblMealEvent, type PantriListEvent } from './handoff'
import { estimateMacros } from './macros'
import { planWeek, type PlanResult } from './planner'
import type { RankRecipe } from './rank'
import { projectShoppingList, type PantryStock, type PlannedMeal, type ShoppingProjection } from './shopping'
import type { StockItem } from './match'

export const toRankRecipe = (r: Recipe): RankRecipe => ({
  id: r.id, title: r.title, servings: r.servings, cuisine: r.cuisine, tags: r.tags, totalSec: r.totalSec ?? ((r.prepSec ?? 0) + (r.cookSec ?? 0) || null),
  favorite: r.favorite, rating: r.rating, wouldCookAgain: r.wouldCookAgain, lastCookedAt: r.lastCookedAt, cookCount: r.cookCount,
  ingredients: r.ingredients.map((i) => ({ itemKey: i.itemKey, item: i.item, quantity: i.quantity, quantityMax: i.quantityMax, unit: i.unit, package: i.package, optional: i.optional })),
})

export const toStock = (p: PantryItem): StockItem & PantryStock => ({
  itemKey: p.itemKey, name: p.name, quantity: p.quantity, unit: p.unit, expiresOn: p.expiresOn, useSoon: p.useSoon,
})

export interface GenerateOptions {
  /** Any day in the target week. */
  day: string
  today: string
  now: number
  slots?: Array<'breakfast' | 'lunch' | 'dinner' | 'snack'>
  skipDays?: string[]
  maxMinutesByDay?: Record<string, number>
  random?: () => number
  jitter?: number
}

/** Fill the unlocked slots of a week and save them. Locked and cooked meals stay. */
export async function generateWeek(repos: Repos, opts: GenerateOptions): Promise<{ weekStart: string; result: PlanResult }> {
  const settings = await repos.profile.getSettings()
  const profile = await repos.profile.getProfile()
  const weekStart = weekStartOf(opts.day, settings.weekStartsOn)
  const plan = await repos.plans.ensureWeek(weekStart, settings.defaultServings)
  const recipes = (await repos.recipes.all()).filter((r) => r.wouldCookAgain !== false).map(toRankRecipe)
  const stock = (await repos.pantry.list()).map(toStock)
  const fixed = plan.entries.filter((e) => e.locked || e.status !== 'planned').map((e) => ({ day: e.day, slot: e.slot, recipeId: e.recipeId }))
  const recent = await repos.plans.recentRecipeIds(addDays(opts.today, -21))
  const result = planWeek({
    recipes, days: weekDays(weekStart), slots: opts.slots, servings: plan.defaultServings, profile, stock, today: opts.today, now: opts.now,
    fixed, skipDays: opts.skipDays, maxMinutesByDay: opts.maxMinutesByDay, recentRecipeIds: recent, random: opts.random, jitter: opts.jitter,
  })
  await repos.plans.replaceUnlocked(plan.id, result.entries.map((e) => ({ day: e.day, slot: e.slot, recipeId: e.recipeId, servings: e.servings, reasons: e.reasons })))
  return { weekStart, result }
}

/** Project the shopping list for a week from the saved plan. */
export async function shoppingForWeek(repos: Repos, weekStart: string, opts: { today?: string; save?: boolean } = {}): Promise<{ projection: ShoppingProjection; planId: string | null; listId: string | null }> {
  const settings = await repos.profile.getSettings()
  const plan = await repos.plans.getWeek(weekStart)
  if (!plan) {
    return { projection: projectShoppingList([], [], { unitSystem: settings.unitSystem }), planId: null, listId: null }
  }
  const meals: PlannedMeal[] = []
  for (const e of plan.entries) {
    if (e.status === 'skipped') continue
    const recipe = e.recipeId ? await repos.recipes.get(e.recipeId) : null
    meals.push({
      entryId: e.id, day: e.day, servings: e.servings,
      recipe: recipe ? { id: recipe.id, title: recipe.title, servings: recipe.servings, ingredients: recipe.ingredients } : null,
    })
  }
  const pantry = (await repos.pantry.list()).map(toStock)
  const projection = projectShoppingList(meals, pantry, {
    unitSystem: settings.unitSystem, assumeStaples: settings.assumeStaples, today: opts.today, aisleOverrides: await repos.profile.aisleOverrides(),
  })
  let listId: string | null = null
  if (opts.save) listId = (await repos.shopping.saveProjection(projection, { name: `Shopping, week of ${weekStart}`, planId: plan.id })).id
  return { projection, planId: plan.id, listId }
}

/** Build the Recpy -> Pantri event for a week and remember that it was sent. */
export async function pantriHandoffForWeek(repos: Repos, weekStart: string, now: number, opts: { today?: string } = {}): Promise<PantriListEvent | null> {
  const { projection, planId, listId } = await shoppingForWeek(repos, weekStart, { today: opts.today, save: true })
  if (!planId || !listId) return null
  const plan = (await repos.plans.getWeek(weekStart))!
  const recipes = new Map<string, { recipeId: string; title: string; servings: number }>()
  for (const e of plan.entries) {
    if (!e.recipeId || e.status === 'skipped') continue
    const r = await repos.recipes.get(e.recipeId)
    if (r) recipes.set(r.id, { recipeId: r.id, title: r.title, servings: (recipes.get(r.id)?.servings ?? 0) + e.servings })
  }
  const event = buildPantriListEvent({ planId, title: `Week of ${weekStart}`, projection, recipes: [...recipes.values()], issuedAt: now })
  await repos.shopping.markHandedOff(listId, event.id, now)
  return event
}

/** The Recpy -> Nibbl event for a finished cook session. */
export async function nibblEventForSession(repos: Repos, sessionId: string, opts: { servingsEaten?: number; eatenAt?: number; now: number }): Promise<NibblMealEvent | null> {
  const s = await repos.cook.get(sessionId)
  if (!s) return null
  const r = await repos.recipes.get(s.recipeId)
  if (!r) return null
  const entry = s.entryId ? (await repos.plans.entries((await repos.plans.getWeekByEntry(s.entryId)) ?? '')).find((e) => e.id === s.entryId) : null
  const estimate = estimateMacros({ id: r.id, title: r.title, servings: r.servings, servingsMax: r.servingsMax, ingredients: r.ingredients, nutrition: r.nutrition }, opts.servingsEaten ?? 1)
  return buildNibblMealEvent({
    sourceRef: `recpy:cook:${s.id}`, title: r.title, estimate, recipeServings: r.servings, eatenAt: opts.eatenAt ?? s.completedAt ?? opts.now,
    meal: entry?.slot ?? 'dinner', issuedAt: opts.now,
  })
}
