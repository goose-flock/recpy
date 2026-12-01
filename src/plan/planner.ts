// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Week planner. Fills the unlocked slots of a week with recipes, one at a time, each
 * chosen with the earlier picks in mind (variety, reuse of ingredients, leftovers).
 *
 * Deterministic for a given input and random source; "regenerate" passes jitter.
 */
import { rankRecipes, type RankContext, type RankProfile, type RankRecipe, type Scored } from './rank'
import type { StockItem } from './match'

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export interface FixedMeal {
  day: string
  slot: Slot
  recipeId: string | null
}

export interface PlanRequest {
  recipes: RankRecipe[]
  days: string[]
  slots?: Slot[]
  servings: number
  profile: RankProfile
  stock: StockItem[]
  today: string
  now: number
  /** Meals that stay as they are (locked or cooked): their slots are skipped and they count for variety. */
  fixed?: FixedMeal[]
  /** Days with no cooking (eating out). */
  skipDays?: string[]
  /** Time limit per day, e.g. a busy Tuesday: { '2026-11-10': 30 }. */
  maxMinutesByDay?: Record<string, number>
  /** Recipes cooked in the last weeks, to avoid repeating them straight away. */
  recentRecipeIds?: string[]
  random?: () => number
  jitter?: number
}

export interface PlannedSlot {
  day: string
  slot: Slot
  recipeId: string
  title: string
  servings: number
  reasons: string[]
}

export interface PlanResult {
  entries: PlannedSlot[]
  warnings: string[]
}

/** Small seedable PRNG so a "regenerate" can be reproduced in a test or a bug report. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function planWeek(req: PlanRequest): PlanResult {
  const slots = req.slots ?? ['dinner']
  const byId = new Map(req.recipes.map((r) => [r.id, r]))
  const warnings: string[] = []
  const entries: PlannedSlot[] = []
  const skip = new Set(req.skipDays ?? [])
  const fixedKey = (d: string, s: Slot) => `${d}|${s}`
  const fixed = new Map((req.fixed ?? []).map((f) => [fixedKey(f.day, f.slot), f]))
  const recent = new Set(req.recentRecipeIds ?? [])
  const used = new Set<string>((req.fixed ?? []).map((f) => f.recipeId).filter((x): x is string => !!x))
  const selected: RankRecipe[] = []
  const pushSelected = (id: string | null) => {
    const r = id ? byId.get(id) : undefined
    if (r) selected.push(r)
  }

  const days = [...req.days].sort()
  const poolFor = (): RankRecipe[] => {
    let pool = req.recipes.filter((r) => !used.has(r.id) && !recent.has(r.id))
    if (pool.length === 0) pool = req.recipes.filter((r) => !used.has(r.id))
    if (pool.length === 0) pool = req.recipes // every recipe used once: repeats are better than empty days
    return pool
  }
  const pick = (day: string, chosen: RankRecipe[]): Scored | undefined => {
    const ctx: RankContext = {
      profile: req.profile, stock: req.stock, today: req.today, now: req.now, selected: chosen,
      maxMinutes: req.maxMinutesByDay?.[day], random: req.random, jitter: req.jitter,
    }
    return rankRecipes(poolFor(), ctx, 1)[0]
  }

  // Most constrained days first (a 15-minute Tuesday must not lose the only quick recipe to Monday),
  // then everything else in calendar order so variety and ingredient reuse follow the week.
  const early = new Map<string, Scored>()
  const constrained = days
    .filter((d) => req.maxMinutesByDay?.[d] !== undefined && !skip.has(d))
    .sort((a, b) => (req.maxMinutesByDay?.[a] ?? 0) - (req.maxMinutesByDay?.[b] ?? 0))
  for (const day of constrained) {
    for (const slot of slots) {
      if (fixed.has(fixedKey(day, slot))) continue
      const best = pick(day, [])
      if (best) {
        used.add(best.recipe.id)
        early.set(fixedKey(day, slot), best)
      } else warnings.push(`${day}: nothing fits in ${req.maxMinutesByDay?.[day]} minutes`)
    }
  }

  for (const day of days) {
    for (const slot of slots) {
      const f = fixed.get(fixedKey(day, slot))
      if (f) {
        pushSelected(f.recipeId)
        continue
      }
      if (skip.has(day)) continue
      const pre = early.get(fixedKey(day, slot))
      if (pre) {
        selected.push(pre.recipe)
        entries.push({ day, slot, recipeId: pre.recipe.id, title: pre.recipe.title, servings: req.servings, reasons: pre.reasons })
        continue
      }
      if (constrained.includes(day) && req.maxMinutesByDay?.[day] !== undefined) continue // already warned
      const best = pick(day, selected)
      if (!best) {
        warnings.push(`${day}: nothing fits`)
        continue
      }
      used.add(best.recipe.id)
      selected.push(best.recipe)
      entries.push({ day, slot, recipeId: best.recipe.id, title: best.recipe.title, servings: req.servings, reasons: best.reasons })
    }
  }
  if (req.recipes.length === 0) warnings.push('no recipes to plan with')
  else if (entries.length > 0 && req.recipes.length < entries.length) warnings.push(`only ${req.recipes.length} recipes for ${entries.length} meals, some repeat`)
  return { entries, warnings }
}

/** Alternatives for one slot, best first, never the current recipe. For the "swap" action. */
export function alternativesFor(req: Omit<PlanRequest, 'days'> & { day: string; slot?: Slot; currentRecipeId?: string | null; limit?: number }): Scored[] {
  const others = (req.fixed ?? []).filter((f) => !(f.day === req.day && f.slot === (req.slot ?? 'dinner')))
  const sel = others.map((f) => req.recipes.find((r) => r.id === f.recipeId)).filter((r): r is RankRecipe => !!r)
  const before = sel.filter((_, i) => others[i].day < req.day)
  const ctx: RankContext = {
    profile: req.profile, stock: req.stock, today: req.today, now: req.now, selected: before,
    maxMinutes: req.maxMinutesByDay?.[req.day], random: req.random, jitter: req.jitter,
  }
  return rankRecipes(req.recipes.filter((r) => r.id !== req.currentRecipeId), ctx, req.limit ?? 5)
}

