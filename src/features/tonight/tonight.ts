// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * What Tonight shows: one call that reads the library, the week's plan, Use up and an open cook
 * session, and returns the state to draw. All the decisions live here and in `reasonLine`; the screen only draws.
 */
import type { Repos } from '../../data/repo'
import type { CookSession, CookTimer, Recipe } from '../../data/types'
import { aisleFor } from '../../lib/foods'
import { weekStartOf } from '../../plan/dates'
import { estimateMacros } from '../../plan/macros'
import { matchRecipe } from '../../plan/match'
import { scoreRecipe, type RankContext, type RankRecipe, type Scored } from '../../plan/rank'
import { toRankRecipe, toStock } from '../../plan/service'
import { shortStep } from '../cook/shortStep'
import { reasonLine, type ReasonInput } from './reasonLine'
import { chipsOf, type UseUpChip } from './useUpChips'

/** A session older than this does not take Tonight over. */
export const STALE_SESSION_MS = 12 * 3_600_000
/** Below this many recipes Tonight leads with adding another. */
export const FEW_RECIPES = 8
export const MAX_ALTERNATES = 4

/** A dish Tonight can show as the pick or as an alternate; everything either needs, so a tap can swap them. */
export interface TonightDish {
  recipeId: string
  title: string
  /** `null` when the recipe has no time. */
  minutes: number | null
  steps: number
  ingredients: number
  /** As the pick, up to three parts: "Uses your chicken · about 42 g protein · ready by 18:12" */
  reason: string
  /** As an alternate, up to two parts. */
  altReason: string
  /** The slab's result: "First, cut the chicken", or the title when the recipe has no steps. */
  firstStep: string
  /** Set when this is tonight's planned dinner (Cook starts from that entry). */
  entryId: string | null
}

export interface CookingNow {
  session: CookSession
  recipeId: string
  title: string
  stepCount: number
  /** `null` in Prep (nothing is "now" yet). */
  now: string | null
  next: string | null
  timers: CookTimer[]
}

export interface StaleSession {
  sessionId: string
  title: string
}

export type TonightData =
  | { state: 'first-run' }
  | { state: 'cooking'; cooking: CookingNow }
  | { state: 'all-excluded'; excludedCount: number }
  | {
      state: 'normal'
      pick: TonightDish
      alternates: TonightDish[]
      /** Fewer than 8 recipes: lead with adding another. */
      few: boolean
      /** Recipes left out by food settings. "Don't suggest it again" recipes are not counted. */
      excludedCount: number
      useUp: UseUpChip[]
      stale: StaleSession | null
    }

export const minutesOf = (r: { totalSec: number | null; prepSec: number | null; cookSec: number | null }): number | null => {
  const sec = r.totalSec ?? ((r.prepSec ?? 0) + (r.cookSec ?? 0) || null)
  return sec === null ? null : Math.max(1, Math.round(sec / 60))
}

function reasonInput(recipe: Recipe, rank: RankRecipe, stock: ReturnType<typeof toStock>[], ctx: { today: string; household: number }): ReasonInput {
  const m = matchRecipe(rank, stock, { today: ctx.today })
  const est = estimateMacros({ id: recipe.id, title: recipe.title, servings: recipe.servings, servingsMax: recipe.servingsMax, ingredients: recipe.ingredients, nutrition: recipe.nutrition })
  const good = est.uncertainty.confidence === 'good' || est.uncertainty.confidence === 'fair'
  return {
    usesSoon: m.usesSoon.slice(0, 2).map((s) => (s.name || s.itemKey).toLowerCase()),
    proteinG: good ? est.perServing.proteinG : null,
    totalMin: minutesOf(recipe),
    meatFree: recipe.ingredients.length > 0 && !recipe.ingredients.some((i) => aisleFor(i.item || i.itemKey).aisle === 'Meat & Seafood'),
    servings: recipe.servings,
    householdSize: ctx.household,
    lastCookedAt: recipe.lastCookedAt,
    cookCount: recipe.cookCount,
    favorite: recipe.favorite,
  }
}

export async function loadTonight(repos: Repos, opts: { today: string; now: number }): Promise<TonightData> {
  const { today, now } = opts
  const all = await repos.recipes.all()
  const byId = new Map(all.map((r) => [r.id, r]))

  // An open cook session: it takes Tonight over for 12 hours.
  let stale: StaleSession | null = null
  const active = await repos.cook.active()
  if (active) {
    const r = byId.get(active.recipeId)
    if (!r) {
      await repos.cook.abandon(active.id) // its recipe is gone: nothing to continue
    } else if (now - active.startedAt < STALE_SESSION_MS) {
      const steps = r.steps
      const here = active.phase === 'prep' ? null : steps[active.currentStep]
      const after = active.phase === 'prep' ? steps[0] : steps[active.currentStep + 1]
      return {
        state: 'cooking',
        cooking: {
          session: active, recipeId: r.id, title: r.title, stepCount: steps.length,
          now: here ? shortStep(here.instruction) : null, next: after ? shortStep(after.instruction) : null,
          timers: await repos.cook.timers(active.id, now),
        },
      }
    } else stale = { sessionId: active.id, title: r.title }
  }

  if (all.length === 0) return { state: 'first-run' }

  const profile = await repos.profile.getProfile()
  const settings = await repos.profile.getSettings()
  const pantry = await repos.pantry.list()
  const stock = pantry.map(toStock)
  const ctx: RankContext = { profile, stock, today, now }
  const household = profile.householdSize

  // "Don't suggest it again" recipes are not candidates, and not counted as left out.
  const candidates = all.filter((r) => r.wouldCookAgain !== false)
  const scored = candidates.map((r) => scoreRecipe(toRankRecipe(r), ctx))
  const ranked = scored.filter((s) => !s.excluded).sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title))
  const excludedCount = scored.length - ranked.length

  // Tonight's planned dinner wins as the pick.
  const plan = await repos.plans.getWeek(weekStartOf(today, settings.weekStartsOn))
  const entry = plan?.entries.find((e) => e.day === today && e.slot === 'dinner' && e.recipeId && e.status === 'planned' && byId.has(e.recipeId)) ?? null
  const plannedRecipe = entry?.recipeId ? byId.get(entry.recipeId)! : null
  const pickScored: Scored | null = plannedRecipe ? (scored.find((s) => s.recipe.id === plannedRecipe.id) ?? scoreRecipe(toRankRecipe(plannedRecipe), ctx)) : (ranked[0] ?? null)

  if (!pickScored) return { state: 'all-excluded', excludedCount }

  const dish = (s: Scored): TonightDish => {
    const r = byId.get(s.recipe.id)!
    const input = reasonInput(r, s.recipe, stock, { today, household })
    const first = r.steps[0]
    return {
      recipeId: r.id, title: r.title, minutes: minutesOf(r), steps: r.steps.length, ingredients: r.ingredients.length,
      reason: reasonLine(input, now, 3), altReason: reasonLine(input, now, 2),
      firstStep: first ? shortStep(first.instruction, { first: true }) || r.title : r.title,
      entryId: entry && entry.recipeId === r.id ? entry.id : null,
    }
  }
  const pick = dish(pickScored)
  const alternates = ranked.filter((s) => s.recipe.id !== pick.recipeId).slice(0, MAX_ALTERNATES).map(dish)

  return {
    state: 'normal', pick, alternates, few: all.length < FEW_RECIPES, excludedCount, useUp: chipsOf(pantry, today), stale,
  }
}

/** Tapping an alternate makes it the pick; the old pick takes its row. The screen swaps without another read. */
export function selectPick(data: Extract<TonightData, { state: 'normal' }>, recipeId: string): Extract<TonightData, { state: 'normal' }> {
  const at = data.alternates.findIndex((a) => a.recipeId === recipeId)
  if (at === -1) return data
  const alternates = data.alternates.slice()
  alternates[at] = data.pick
  return { ...data, pick: data.alternates[at], alternates }
}
