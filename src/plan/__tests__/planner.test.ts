// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { alternativesFor, mulberry32, planWeek, type PlanRequest } from '../planner'
import { decideTonight, exclusionReason, rankRecipes, scoreRecipe, type RankContext, type RankProfile } from '../rank'
import { DAY, NOW, TODAY, rankRecipe } from './helpers'
import { weekDays } from '../dates'

const profile: RankProfile = { diets: [], allergens: [], dislikes: [], cuisines: {} }
const ctx = (extra: Partial<RankContext> = {}): RankContext => ({ profile, stock: [], today: TODAY, now: NOW, ...extra })

const lib = () => [
  rankRecipe('ramen', 'Spicy Miso Ramen', ['200 g ramen noodles', '3 tbsp miso paste', '2 eggs', '3 green onions'], { cuisine: 'Japanese', totalSec: 45 * 60, tags: ['soup'] }),
  rankRecipe('risotto', 'Mushroom Risotto', ['300 g arborio rice', '250 g mushrooms', '1 onion', '50 g parmesan'], { cuisine: 'Italian', totalSec: 40 * 60 }),
  rankRecipe('burger', 'Smash Burger', ['400 g ground beef', '4 burger buns', '1 onion'], { cuisine: 'American', totalSec: 20 * 60 }),
  rankRecipe('dal', 'Red Lentil Dal', ['250 g red lentils', '1 onion', '2 cloves garlic', '1 tbsp curry powder'], { cuisine: 'Indian', totalSec: 30 * 60, tags: ['vegan'] }),
  rankRecipe('salad', 'Greek Salad', ['4 tomatoes', '1 cucumber', '200 g feta'], { cuisine: 'Greek', totalSec: 10 * 60 }),
  rankRecipe('tacos', 'Chicken Tacos', ['500 g chicken thighs', '8 tortillas', '1 onion', '1 lime'], { cuisine: 'Mexican', totalSec: 35 * 60 }),
  rankRecipe('stew', 'Beef Stew', ['800 g beef', '3 carrots', '2 onions'], { cuisine: 'British', totalSec: 180 * 60 }),
]

describe('exclusionReason', () => {
  const r = rankRecipe('x', 'X', ['200 g peanut butter', '2 slices bread', '1 chicken breast', '1 cup milk'])
  it('allergens match any ingredient word', () => {
    expect(exclusionReason(r, { ...profile, allergens: ['peanut'] })).toMatch(/peanut/)
    expect(exclusionReason(r, { ...profile, allergens: ['shellfish'] })).toBeNull()
  })
  it('dislikes', () => {
    expect(exclusionReason(r, { ...profile, dislikes: ['milk'] })).toMatch(/dislike/)
  })
  it('diets', () => {
    expect(exclusionReason(r, { ...profile, diets: ['vegetarian'] })).toMatch(/meat/)
    expect(exclusionReason(rankRecipe('v', 'V', ['1 cup milk', '2 eggs']), { ...profile, diets: ['vegan'] })).toMatch(/dairy/)
    expect(exclusionReason(rankRecipe('v', 'V', ['1 salmon fillet']), { ...profile, diets: ['vegetarian'] })).toMatch(/fish/)
    expect(exclusionReason(rankRecipe('v', 'V', ['1 salmon fillet']), { ...profile, diets: ['pescatarian'] })).toBeNull()
    expect(exclusionReason(rankRecipe('v', 'V', ['200 g pasta']), { ...profile, diets: ['gluten-free'] })).toMatch(/gluten/)
    expect(exclusionReason(rankRecipe('v', 'V', ['200 g rice']), { ...profile, diets: ['vegan', 'gluten-free'] })).toBeNull()
  })
  it('optional ingredients do not exclude', () => {
    expect(exclusionReason(rankRecipe('v', 'V', ['200 g rice', '1 tbsp peanuts (optional)']), { ...profile, allergens: ['peanut'] })).toBeNull()
  })
})

describe('scoreRecipe', () => {
  const base = rankRecipe('a', 'A', ['1 onion'])
  it('favourites, ratings and "cook again" lift the score', () => {
    const s0 = scoreRecipe(base, ctx()).score
    expect(scoreRecipe({ ...base, favorite: true }, ctx()).score).toBeGreaterThan(s0)
    expect(scoreRecipe({ ...base, rating: 5 }, ctx()).score).toBeGreaterThan(s0)
    expect(scoreRecipe({ ...base, rating: 1 }, ctx()).score).toBeLessThan(s0)
    expect(scoreRecipe({ ...base, wouldCookAgain: false }, ctx()).score).toBeLessThan(s0 - 30)
  })
  it('penalises what you cooked recently, forgives old', () => {
    const fresh = scoreRecipe({ ...base, lastCookedAt: NOW - 2 * DAY, cookCount: 1 }, ctx()).score
    const old = scoreRecipe({ ...base, lastCookedAt: NOW - 60 * DAY, cookCount: 1 }, ctx())
    expect(old.score).toBeGreaterThan(fresh)
    expect(old.reasons.join(' ')).toMatch(/haven't cooked it in/)
  })
  it('likes cuisines', () => {
    const r = { ...base, cuisine: 'Thai' }
    expect(scoreRecipe(r, ctx({ profile: { ...profile, cuisines: { thai: 2 } } })).score).toBeGreaterThan(scoreRecipe(r, ctx()).score)
    expect(scoreRecipe(r, ctx({ profile: { ...profile, cuisines: { thai: -2 } } })).score).toBeLessThan(scoreRecipe(r, ctx()).score)
  })
  it('prefers quick', () => {
    expect(scoreRecipe({ ...base, totalSec: 600 }, ctx()).score).toBeGreaterThan(scoreRecipe({ ...base, totalSec: 7200 }, ctx()).score)
  })
  it('excludes over the time limit with a reason', () => {
    const s = scoreRecipe({ ...base, totalSec: 3600 }, ctx({ maxMinutes: 30 }))
    expect(s.excluded).toMatch(/60 min/)
  })
  it('a recipe with unknown time is not excluded by a limit', () => {
    expect(scoreRecipe({ ...base, totalSec: null }, ctx({ maxMinutes: 30 })).excluded).toBeNull()
  })
  it('rewards using stock and especially use-soon stock', () => {
    const stock = [{ itemKey: 'onion', name: 'Onion', quantity: null, unit: null }]
    const soon = [{ itemKey: 'onion', name: 'Onion', quantity: null, unit: null, useSoon: true }]
    const none = scoreRecipe(base, ctx())
    const have = scoreRecipe(base, ctx({ stock }))
    const use = scoreRecipe(base, ctx({ stock: soon }))
    expect(have.score).toBeGreaterThan(none.score)
    expect(use.score).toBeGreaterThan(have.score)
    expect(use.reasons.join(' ')).toMatch(/Uses up your onion/)
  })
  it('penalises the same cuisine as earlier picks and rewards reusing ingredients', () => {
    const prev = rankRecipe('p', 'P', ['1 bunch cilantro', '1 lime'], { cuisine: 'Mexican' })
    const a = rankRecipe('a', 'A', ['1 bunch cilantro', '200 g rice'], { cuisine: 'Thai' })
    const b = rankRecipe('b', 'B', ['1 bunch cilantro', '200 g rice'], { cuisine: 'Mexican' })
    const sa = scoreRecipe(a, ctx({ selected: [prev] }))
    const sb = scoreRecipe(b, ctx({ selected: [prev] }))
    expect(sa.score).toBeGreaterThan(sb.score)
    expect(sa.reasons.join(' ')).toMatch(/Reuses cilantro/)
  })
  it('is deterministic without jitter and varies with it', () => {
    const r1 = scoreRecipe(base, ctx({ jitter: 8, random: mulberry32(1) })).score
    const r2 = scoreRecipe(base, ctx({ jitter: 8, random: mulberry32(2) })).score
    expect(r1).not.toBe(r2)
    expect(scoreRecipe(base, ctx()).score).toBe(scoreRecipe(base, ctx()).score)
  })
})

describe('decideTonight', () => {
  it('picks something quick when you have 15 minutes', () => {
    const d = decideTonight(lib(), ctx({ maxMinutes: 15 }))
    expect(d.primary?.recipe.id).toBe('salad')
    expect(d.alternates).toEqual([])
    expect(d.excludedCount).toBe(6)
  })
  it('uses what is in the fridge', () => {
    const stock = ['ground beef', 'burger bun', 'onion'].map((n) => ({ itemKey: n, name: n, quantity: null, unit: null }))
    expect(decideTonight(lib(), ctx({ stock })).primary?.recipe.id).toBe('burger')
  })
  it('returns nothing sensible when nothing fits', () => {
    const d = decideTonight(lib(), ctx({ maxMinutes: 5 }))
    expect(d.primary).toBeNull()
  })
  it('respects diets', () => {
    const d = decideTonight(lib(), ctx({ profile: { ...profile, diets: ['vegetarian'] } }))
    expect(['burger', 'tacos', 'stew']).not.toContain(d.primary?.recipe.id)
    expect(rankRecipes(lib(), ctx({ profile: { ...profile, diets: ['vegetarian'] } }), 20).map((s) => s.recipe.id)).not.toContain('burger')
  })
})

describe('planWeek', () => {
  const days = weekDays('2026-11-09')
  const req = (extra: Partial<PlanRequest> = {}): PlanRequest => ({
    recipes: lib(), days, servings: 2, profile, stock: [], today: TODAY, now: NOW, ...extra,
  })
  it('fills every day with a distinct recipe', () => {
    const { entries, warnings } = planWeek(req())
    expect(entries).toHaveLength(7)
    expect(new Set(entries.map((e) => e.recipeId)).size).toBe(7)
    expect(entries.map((e) => e.day)).toEqual(days)
    expect(entries.every((e) => e.servings === 2 && e.slot === 'dinner')).toBe(true)
    expect(warnings).toEqual([])
  })
  it('is deterministic', () => {
    expect(planWeek(req())).toEqual(planWeek(req()))
  })
  it('regenerating with jitter and a seed gives a different but reproducible plan', () => {
    const a = planWeek(req({ jitter: 40, random: mulberry32(7) }))
    const a2 = planWeek(req({ jitter: 40, random: mulberry32(7) }))
    const plain = planWeek(req())
    expect(a).toEqual(a2)
    expect(a.entries.map((e) => e.recipeId)).not.toEqual(plain.entries.map((e) => e.recipeId))
  })
  it('keeps fixed meals and plans around them', () => {
    const { entries } = planWeek(req({ fixed: [{ day: days[2], slot: 'dinner', recipeId: 'dal' }] }))
    expect(entries).toHaveLength(6)
    expect(entries.map((e) => e.day)).not.toContain(days[2])
    expect(entries.map((e) => e.recipeId)).not.toContain('dal')
  })
  it('skips eating-out days', () => {
    const { entries } = planWeek(req({ skipDays: [days[4], days[5]] }))
    expect(entries).toHaveLength(5)
  })
  it('puts quick meals on busy days', () => {
    const { entries, warnings } = planWeek(req({ maxMinutesByDay: { [days[1]]: 15 } }))
    expect(entries.find((e) => e.day === days[1])?.recipeId).toBe('salad')
    expect(warnings).toEqual([])
  })
  it('warns when a busy day has nothing', () => {
    const { entries, warnings } = planWeek(req({ maxMinutesByDay: { [days[1]]: 5 } }))
    expect(entries.find((e) => e.day === days[1])).toBeUndefined()
    expect(warnings[0]).toMatch(/nothing fits in 5 minutes/)
  })
  it('repeats rather than leaving days empty, and says so', () => {
    const { entries, warnings } = planWeek(req({ recipes: lib().slice(0, 3) }))
    expect(entries).toHaveLength(7)
    expect(warnings.join(' ')).toMatch(/only 3 recipes/)
  })
  it('avoids what was cooked lately when it can', () => {
    const { entries } = planWeek(req({ recipes: lib().slice(0, 6), recentRecipeIds: ['ramen', 'risotto'] }))
    expect(entries.slice(0, 4).map((e) => e.recipeId)).not.toContain('ramen')
  })
  it('says so with no recipes', () => {
    const r = planWeek(req({ recipes: [] }))
    expect(r.entries).toEqual([])
    expect(r.warnings).toContain('no recipes to plan with')
  })
  it('plans several slots a day', () => {
    const { entries } = planWeek(req({ slots: ['lunch', 'dinner'], days: days.slice(0, 2) }))
    expect(entries).toHaveLength(4)
    expect(entries.map((e) => e.slot)).toEqual(['lunch', 'dinner', 'lunch', 'dinner'])
  })
  it('never plans an excluded recipe', () => {
    const { entries } = planWeek(req({ profile: { ...profile, allergens: ['egg'] } }))
    expect(entries.map((e) => e.recipeId)).not.toContain('ramen')
  })
  it('gives each pick its reasons', () => {
    const stock = [{ itemKey: 'carrot', name: 'Carrots', quantity: null, unit: null, useSoon: true }]
    const { entries } = planWeek(req({ stock }))
    expect(entries.find((e) => e.recipeId === 'stew')?.reasons.join(' ')).toMatch(/Uses up your carrots/)
  })
})

describe('alternativesFor', () => {
  it('lists swaps, not the current recipe, honouring the day limit', () => {
    const days = weekDays('2026-11-09')
    const alts = alternativesFor({
      recipes: lib(), day: days[1], currentRecipeId: 'salad', limit: 3, servings: 2, profile, stock: [], today: TODAY, now: NOW,
      maxMinutesByDay: { [days[1]]: 35 },
    })
    expect(alts.map((a) => a.recipe.id)).not.toContain('salad')
    expect(alts.map((a) => a.recipe.id)).not.toContain('stew')
    expect(alts.length).toBeLessThanOrEqual(3)
  })
})
