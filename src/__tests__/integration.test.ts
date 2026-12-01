// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openMemoryDb } from '../data/testDb'
import { createRepos } from '../data/repo'
import { importPaprika, importRecipes, importRecipesFromHtml } from '../import'
import { makeZip, paprikaEntry } from '../import/__tests__/zip-helper'
import { fitsEvent } from '@goose/flock-events'
import { generateWeek, mulberry32, nibblEventForSession, shoppingForWeek } from '../plan'
import { buildPantriAddItems } from '../flock/pantri'

const fixtures = join(__dirname, '..', 'import', 'fixtures')
const NOW = Date.UTC(2026, 10, 6, 12)
const TODAY = '2026-11-06'

async function world() {
  const db = await openMemoryDb()
  let t = NOW
  const repos = createRepos(db, { now: () => (t += 1) })
  const summaries = []
  for (const f of readdirSync(fixtures).filter((x) => x.endsWith('.html')).sort()) {
    const { recipes, warnings } = importRecipesFromHtml(readFileSync(join(fixtures, f), 'utf8'), { url: `https://fixture.test/${f}` })
    summaries.push(await importRecipes(repos, recipes, warnings))
  }
  return { db, repos, summaries }
}

describe('import into the database', () => {
  it('imports the five page structures and skips the page with no recipe', async () => {
    const { repos, summaries } = await world()
    expect(summaries.map((s) => s.created)).toEqual([1, 1, 1, 1, 1, 0])
    expect(await repos.recipes.count()).toBe(5)
    const ragu = (await repos.recipes.list({ search: 'ragu' }))[0]
    expect(ragu).toMatchObject({ servings: 6, totalSec: 12_000, sourceUrl: expect.stringContaining('3-malformed') })
  })

  it('is idempotent', async () => {
    const { repos } = await world()
    const again = []
    for (const f of readdirSync(fixtures).filter((x) => x.endsWith('.html')).sort()) {
      const { recipes } = importRecipesFromHtml(readFileSync(join(fixtures, f), 'utf8'), { url: `https://fixture.test/${f}` })
      again.push(await importRecipes(repos, recipes))
    }
    expect(again.map((s) => [s.created, s.skipped])).toEqual([[0, 1], [0, 1], [0, 1], [0, 1], [0, 1], [0, 0]])
    expect(await repos.recipes.count()).toBe(5)
  })

  it('stores parsed ingredients, packages, timers and declared nutrition', async () => {
    const { repos } = await world()
    const ragu = (await repos.recipes.get((await repos.recipes.list({ search: 'ragu' }))[0].id))!
    const tomatoes = ragu.ingredients.find((i) => i.itemKey === 'canned tomato')!
    expect(tomatoes).toMatchObject({ quantity: 2, unit: 'can', package: { quantity: 400, unit: 'g' } })
    expect(ragu.steps[2].timers[0].seconds).toBe(10_800)
    expect(ragu.nutrition?.kcal).toBe(711)
    const muffins = (await repos.recipes.list({ search: 'muffins' }))[0]
    expect(muffins.tags).toEqual(expect.arrayContaining(['american']))
  })

  it('imports a Paprika archive and reports the photo for the app to store', async () => {
    const { repos } = await world()
    const zip = makeZip([
      { name: 'A.paprikarecipe', data: paprikaEntry({ uid: 'u1', name: 'Dal', ingredients: '1 cup red lentils\n2 cloves garlic', directions: 'Simmer 20 minutes.', servings: '4', photo_data: 'AAAA' }) },
      { name: 'B.paprikarecipe', data: paprikaEntry({ uid: 'u2', name: '', ingredients: '1 egg', directions: 'x' }) },
    ])
    const parsed = await importPaprika(zip)
    const first = await importRecipes(repos, parsed.recipes, parsed.warnings)
    expect(first).toMatchObject({ created: 1, failed: 1 })
    expect(first.images).toEqual([{ recipeId: first.recipeIds[0], base64: 'AAAA' }])
    const second = await importRecipes(repos, parsed.recipes)
    expect(second).toMatchObject({ created: 0, skipped: 1, failed: 1 })
  })
})

describe('week -> list -> handoff', () => {
  it('never plans a recipe marked "not again"', async () => {
    const { repos } = await world()
    const all = await repos.recipes.list({})
    const banned = all[0]
    await repos.recipes.setWouldCookAgain(banned.id, false)
    const { result } = await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW })
    expect(result.entries.length).toBeGreaterThan(0)
    expect(result.entries.some((e) => e.recipeId === banned.id)).toBe(false)
  })

  it('generates a week, projects the list and builds the Pantri event', async () => {
    const { repos } = await world()
    await repos.pantry.add({ name: 'Eggs', quantity: 6 })
    const { weekStart, result } = await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW })
    expect(weekStart).toBe('2026-11-02')
    expect(result.entries).toHaveLength(7) // five recipes for seven days: two repeat, and it says so
    expect(result.warnings.join(' ')).toMatch(/only 5 recipes/)
    const plan = (await repos.plans.getWeek(weekStart))!
    expect(plan.entries).toHaveLength(7)
    const { projection } = await shoppingForWeek(repos, weekStart, { today: TODAY })
    expect(projection.items.length).toBeGreaterThan(10)
    expect(projection.items.every((i) => i.recipes.length > 0)).toBe(true)
    const built = buildPantriAddItems({ projection, planId: plan.id, weekStart, issuedAt: NOW })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.event.action).toBe('pantri.add_items')
    expect(built.event.input.items.length).toBe(projection.items.length)
    expect(fitsEvent(built.event)).toBe(true)
    // sending again produces the same id: Pantri can ignore the duplicate
    const again = buildPantriAddItems({ projection, planId: plan.id, weekStart, issuedAt: NOW + 5000 })
    expect(again.ok && again.event.id).toBe(built.event.id)
  })

  it('regenerating keeps locked meals', async () => {
    const { repos } = await world()
    const first = await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW })
    const plan = (await repos.plans.getWeek(first.weekStart))!
    const keep = plan.entries[1]
    await repos.plans.setLocked(keep.id, true)
    await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW, jitter: 50, random: mulberry32(3) })
    const after = (await repos.plans.getWeek(first.weekStart))!
    expect(after.entries.find((e) => e.id === keep.id)).toMatchObject({ recipeId: keep.recipeId, locked: true })
  })

  it('the pantry changes the list', async () => {
    const { repos } = await world()
    const { weekStart } = await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW })
    const before = (await shoppingForWeek(repos, weekStart, { today: TODAY })).projection
    await repos.pantry.add({ name: 'Garlic', quantity: 2, unit: 'head', location: 'pantry' })
    await repos.pantry.add({ name: 'Flour' })
    const after = (await shoppingForWeek(repos, weekStart, { today: TODAY })).projection
    expect(after.items.length).toBeLessThan(before.items.length)
    expect(after.covered.map((c) => c.itemKey)).toContain('flour')
  })

  it('an empty week projects an empty list', async () => {
    const { repos } = await world()
    const { projection, planId } = await shoppingForWeek(repos, '2030-01-07')
    expect(projection.items).toEqual([])
    expect(planId).toBeNull()
    expect(buildPantriAddItems({ projection, planId: 'x', weekStart: '2030-01-07', issuedAt: NOW })).toEqual({ ok: false, reason: 'empty', skipped: 0 })
  })

  it('respects a US unit setting', async () => {
    const { repos } = await world()
    await repos.profile.saveSettings({ unitSystem: 'us' })
    const { weekStart } = await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW })
    const { projection } = await shoppingForWeek(repos, weekStart)
    expect(projection.unitSystem).toBe('us')
    expect(projection.items.some((i) => ['cup', 'oz', 'lb'].includes(i.unit ?? ''))).toBe(true)
    expect(projection.items.some((i) => ['g', 'kg', 'ml', 'l'].includes(i.unit ?? ''))).toBe(false)
  })

  it('excludes recipes the profile cannot eat', async () => {
    const { repos } = await world()
    await repos.profile.saveProfile({ allergens: ['egg'] })
    const { result } = await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW })
    const titles = result.entries.map((e) => e.title)
    expect(titles).not.toContain('Ripe Banana Loaf')
    expect(titles).not.toContain('Oat Berry Muffins')
  })
})

describe('cooking -> Nibbl', () => {
  it('builds a macros event with its uncertainty after a cook', async () => {
    const { repos } = await world()
    const { weekStart } = await generateWeek(repos, { day: TODAY, today: TODAY, now: NOW })
    const entry = (await repos.plans.getWeek(weekStart))!.entries[0]
    const s = await repos.cook.start({ recipeId: entry.recipeId!, entryId: entry.id })
    await repos.cook.finish(s.id, { rating: 4, completedAt: NOW })
    const ev = (await nibblEventForSession(repos, s.id, { now: NOW + 1000 }))!
    expect(ev).toMatchObject({ type: 'recpy.meal_cooked', recipeId: entry.recipeId, sourceRef: `recpy:cook:${s.id}`, meal: 'dinner', eatenAt: NOW })
    expect(ev.uncertainty.basis).toMatch(/declared|ingredients/)
    expect(ev.uncertainty.kcalLow).toBeLessThan(ev.uncertainty.kcalHigh)
    expect(fitsEvent(ev)).toBe(true)
    expect(await nibblEventForSession(repos, 'missing', { now: NOW })).toBeNull()
  })
})
