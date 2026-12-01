// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Recipe ranking: one scorer for "what do I cook tonight" and for filling a week.
 * The score adds up comfort with the cuisine, total time, a variety penalty and a
 * use-up-leftovers bonus.
 *
 * Every point of the score has a reason string, so the UI can say why.
 */
import { findFood } from '../lib/foods'
import { singularize } from '../lib/item'
import { matchRecipe, type MatchRecipe, type StockItem } from './match'

export interface RankRecipe extends MatchRecipe {
  title: string
  cuisine: string | null
  tags: string[]
  totalSec: number | null
  favorite: boolean
  /** The user's 1..5, if any. */
  rating: number | null
  wouldCookAgain: boolean | null
  /** Epoch ms of the last cook, if any. */
  lastCookedAt: number | null
  cookCount: number
}

export interface RankProfile {
  diets: string[]
  allergens: string[]
  dislikes: string[]
  /** -2..2 */
  cuisines: Record<string, number>
}

export interface RankContext {
  profile: RankProfile
  stock: StockItem[]
  /** Today as YYYY-MM-DD. */
  today: string
  /** Epoch ms for "now", for recency. */
  now: number
  /** Hard cap in minutes; recipes with a longer known time are excluded. */
  maxMinutes?: number
  /** Meals already chosen (earlier in the week), in order, for variety and ingredient reuse. */
  selected?: RankRecipe[]
  /** Random in 0..1 for the regenerate shake-up. */
  random?: () => number
  /** 0 = deterministic. Typical 8 for "give me something else". */
  jitter?: number
}

export const WEIGHTS = {
  favorite: 15,
  ratingPerStar: 6, // (rating - 3) * 6
  wouldCookAgainYes: 10,
  wouldCookAgainNo: -40,
  cuisinePerStep: 10,
  timePerThreeMinutes: -1, // -1 per 3 minutes
  recentPerDay: -3, // within 14 days
  neverCooked: 5,
  pantryCoverage: 40,
  useSoonEach: 25,
  useSoonCap: 50,
  sameCuisineAsSelected: -15,
  sharedTagEach: -5,
  sharedIngredientEach: 4,
  sharedIngredientCap: 12,
} as const

const MEAT = /\b(chicken|beef|pork|lamb|turkey|duck|bacon|ham|sausage|chorizo|steak|mince|veal|salami|prosciutto)\b/
const FISH = /\b(salmon|tuna|cod|shrimp|prawn|fish|anchov|crab|lobster|mussel|squid|scallop|trout|haddock)\w*/
const DAIRY_EGG = /\b(milk|cheese|butter|cream|yogurt|egg|ghee|honey|mozzarella|parmesan|cheddar|feta|ricotta|mascarpone)\b/
const GLUTEN = /\b(flour|pasta|spaghetti|noodle|bread|bun|tortilla|pita|naan|couscous|soy sauce|bread crumb|panko|barley|seitan|beer)\b/

export function exclusionReason(recipe: MatchRecipe, profile: RankProfile): string | null {
  const keys = recipe.ingredients.filter((i) => !i.optional).map((i) => `${i.itemKey} ${i.item}`.toLowerCase())
  const words = (s: string) => s.split(/\s+/).map(singularize)
  for (const a of profile.allergens) {
    const w = words(a.toLowerCase())
    const hit = keys.find((k) => w.every((x) => words(k).includes(x)))
    if (hit) return `contains ${a}`
  }
  for (const d of profile.dislikes) {
    const w = words(d.toLowerCase())
    if (keys.some((k) => w.every((x) => words(k).includes(x)))) return `contains ${d}, which you dislike`
  }
  for (const diet of profile.diets.map((x) => x.toLowerCase())) {
    if ((diet === 'vegetarian' || diet === 'vegan' || diet === 'pescatarian') && keys.some((k) => MEAT.test(k))) return `has meat, you eat ${diet}`
    if ((diet === 'vegetarian' || diet === 'vegan') && keys.some((k) => FISH.test(k))) return `has fish, you eat ${diet}`
    if (diet === 'vegan' && keys.some((k) => DAIRY_EGG.test(k))) return 'has dairy or eggs, you eat vegan'
    if ((diet === 'gluten-free' || diet === 'gluten free') && keys.some((k) => GLUTEN.test(k))) return 'has gluten'
  }
  return null
}

const norm = (s: string | null): string => (s ?? '').toLowerCase().trim()
const MS_DAY = 86_400_000

export interface Scored {
  recipe: RankRecipe
  score: number
  reasons: string[]
  excluded: string | null
  coverage: number
  missing: string[]
}

export function scoreRecipe(recipe: RankRecipe, ctx: RankContext): Scored {
  const reasons: string[] = []
  const excluded = exclusionReason(recipe, ctx.profile)
  const minutes = recipe.totalSec !== null ? recipe.totalSec / 60 : null
  const base: Scored = { recipe, score: 0, reasons, excluded, coverage: 0, missing: [] }
  if (excluded) return base
  if (ctx.maxMinutes !== undefined && minutes !== null && minutes > ctx.maxMinutes) return { ...base, excluded: `takes ${Math.round(minutes)} min, you have ${ctx.maxMinutes}` }

  let score = 0
  const add = (pts: number, reason?: string) => {
    score += pts
    if (reason) reasons.push(reason)
  }

  if (recipe.favorite) add(WEIGHTS.favorite, 'One of your favourites')
  if (recipe.rating !== null && recipe.rating !== 3) add((recipe.rating - 3) * WEIGHTS.ratingPerStar, recipe.rating >= 4 ? `You rated it ${recipe.rating}/5` : undefined)
  if (recipe.wouldCookAgain === true) add(WEIGHTS.wouldCookAgainYes, 'You wanted to cook it again')
  if (recipe.wouldCookAgain === false) add(WEIGHTS.wouldCookAgainNo)

  const comfort = ctx.profile.cuisines[norm(recipe.cuisine)] ?? ctx.profile.cuisines[recipe.cuisine ?? ''] ?? 0
  if (comfort) add(comfort * WEIGHTS.cuisinePerStep, comfort > 0 ? `You like ${recipe.cuisine}` : undefined)

  if (minutes !== null) add(Math.round((minutes / 3) * WEIGHTS.timePerThreeMinutes), minutes <= 30 ? `Ready in ${Math.round(minutes)} min` : undefined)

  if (recipe.lastCookedAt !== null) {
    const days = Math.floor((ctx.now - recipe.lastCookedAt) / MS_DAY)
    if (days >= 0 && days < 14) add((14 - days) * WEIGHTS.recentPerDay, undefined)
    else if (days >= 42) reasons.push(`You haven't cooked it in ${Math.round(days / 7)} weeks`)
  } else if (recipe.cookCount === 0) add(WEIGHTS.neverCooked, undefined)

  const m = matchRecipe(recipe, ctx.stock, { today: ctx.today })
  add(m.coverage * WEIGHTS.pantryCoverage, m.coverage >= 0.8 ? 'You have most of it' : undefined)
  if (m.usesSoon.length) {
    const pts = Math.min(m.usesSoon.length * WEIGHTS.useSoonEach, WEIGHTS.useSoonCap)
    add(pts, `Uses up your ${m.usesSoon.slice(0, 2).map((s) => s.name.toLowerCase()).join(' and ')}`)
  }

  const selected = ctx.selected ?? []
  if (selected.length) {
    const cuisines = new Set(selected.map((r) => norm(r.cuisine)).filter(Boolean))
    if (recipe.cuisine && cuisines.has(norm(recipe.cuisine))) add(WEIGHTS.sameCuisineAsSelected)
    const tags = new Set(selected.flatMap((r) => r.tags))
    add(recipe.tags.filter((t) => tags.has(t)).length * WEIGHTS.sharedTagEach)
    // reusing an ingredient from the previous meal cuts waste (fresh herbs, half a cabbage)
    const prev = selected[selected.length - 1]
    const prevKeys = new Set(prev.ingredients.map((i) => i.itemKey))
    const shared = recipe.ingredients.filter((i) => prevKeys.has(i.itemKey) && !i.optional && findFood(i.itemKey)?.staple !== true && !['salt', 'pepper', 'water', 'olive oil', 'vegetable oil'].includes(i.itemKey))
    if (shared.length) {
      add(Math.min(shared.length * WEIGHTS.sharedIngredientEach, WEIGHTS.sharedIngredientCap), `Reuses ${shared.slice(0, 2).map((i) => i.item).join(' and ')} from the meal before`)
    }
  }

  if (ctx.jitter && ctx.random) score += ctx.jitter * ctx.random()
  return { recipe, score: Math.round(score * 100) / 100, reasons: reasons.slice(0, 3), excluded: null, coverage: m.coverage, missing: m.missing.map((i) => i.item) }
}

/** Ranked suggestions for one meal, excluded recipes dropped. */
export function rankRecipes(recipes: RankRecipe[], ctx: RankContext, limit = 10): Scored[] {
  return recipes
    .map((r) => scoreRecipe(r, ctx))
    .filter((s) => !s.excluded)
    .sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title))
    .slice(0, limit)
}

/** The "deciding" situation: tonight, with so many minutes. Returns a primary pick and a few alternates. */
export function decideTonight(recipes: RankRecipe[], ctx: RankContext): { primary: Scored | null; alternates: Scored[]; excludedCount: number } {
  const all = recipes.map((r) => scoreRecipe(r, ctx))
  const ranked = all.filter((s) => !s.excluded).sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title))
  return { primary: ranked[0] ?? null, alternates: ranked.slice(1, 4), excludedCount: all.length - ranked.length }
}
