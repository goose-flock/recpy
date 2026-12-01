// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { PANCAKES, RAMEN, setup } from './helpers'

describe('pantry repo', () => {
  it('adds items with a normalised key', async () => {
    const { repos } = await setup()
    const m = await repos.pantry.add({ name: 'Whole Milk', quantity: 1, unit: 'l', expiresOn: '2026-11-10' })
    expect(m).toMatchObject({ itemKey: 'milk', quantity: 1, unit: 'l', location: 'fridge', useSoon: false })
  })
  it('adds from a line with the recipe parser', async () => {
    const { repos } = await setup()
    const p = await repos.pantry.addFromLine('2 cups chopped onion', { location: 'freezer' })
    expect(p).toMatchObject({ name: 'onion', quantity: 2, unit: 'cup', itemKey: 'onion', location: 'freezer' })
    expect(await repos.pantry.addFromLine('   ')).toBeNull()
  })
  it('lists use-soon first, then by expiry', async () => {
    const { repos } = await setup()
    await repos.pantry.add({ name: 'Yogurt', expiresOn: '2026-11-20' })
    await repos.pantry.add({ name: 'Spinach', expiresOn: '2026-11-08' })
    await repos.pantry.add({ name: 'Leftover rice', useSoon: true })
    await repos.pantry.add({ name: 'Rice', location: 'pantry' })
    expect((await repos.pantry.list()).map((p) => p.name)).toEqual(['Leftover rice', 'Spinach', 'Yogurt', 'Rice'])
    expect((await repos.pantry.list('pantry')).map((p) => p.name)).toEqual(['Rice'])
  })
  it('finds what to use soon', async () => {
    const { repos } = await setup()
    await repos.pantry.add({ name: 'Yogurt', expiresOn: '2026-11-20' })
    await repos.pantry.add({ name: 'Spinach', expiresOn: '2026-11-08' })
    await repos.pantry.add({ name: 'Old milk', expiresOn: '2026-11-01' })
    await repos.pantry.add({ name: 'Leftover rice', useSoon: true })
    expect((await repos.pantry.useSoon('2026-11-06', 3)).map((p) => p.name)).toEqual(['Old milk', 'Spinach', 'Leftover rice'])
  })
  it('updates, consumes and removes', async () => {
    const { repos } = await setup()
    const p = await repos.pantry.add({ name: 'Flour', quantity: 1000, unit: 'g', location: 'pantry' })
    expect((await repos.pantry.update(p.id, { quantity: 800 }))?.quantity).toBe(800)
    expect((await repos.pantry.update(p.id, { name: 'Bread flour' }))?.itemKey).toBe('bread flour')
    expect((await repos.pantry.consume(p.id, 300))?.quantity).toBe(500)
    expect(await repos.pantry.consume(p.id, 500)).toBeNull()
    expect(await repos.pantry.get(p.id)).toBeNull()
    expect(await repos.pantry.update('missing', { name: 'x' })).toBeNull()
    expect(await repos.pantry.remove('missing')).toBe(false)
  })
  it('consuming an item with no amount removes it', async () => {
    const { repos } = await setup()
    const p = await repos.pantry.add({ name: 'Salt' })
    expect(await repos.pantry.consume(p.id, 1)).toBeNull()
  })
})

describe('plan repo', () => {
  it('creates one plan per week and reuses it', async () => {
    const { repos } = await setup()
    const a = await repos.plans.ensureWeek('2026-11-09', 3)
    const b = await repos.plans.ensureWeek('2026-11-09', 5)
    expect(b.id).toBe(a.id)
    expect(b.defaultServings).toBe(3)
    expect(await repos.plans.getWeek('2026-11-16')).toBeNull()
  })
  it('keeps one meal per slot and orders by day and slot', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    const plan = await repos.plans.ensureWeek('2026-11-09')
    await repos.plans.setEntry(plan.id, { day: '2026-11-10', slot: 'dinner', recipeId: r.id, servings: 2 })
    await repos.plans.setEntry(plan.id, { day: '2026-11-09', slot: 'dinner', title: 'Takeaway', servings: 2 })
    await repos.plans.setEntry(plan.id, { day: '2026-11-10', slot: 'breakfast', recipeId: r.id, servings: 2 })
    const again = await repos.plans.setEntry(plan.id, { day: '2026-11-10', slot: 'dinner', recipeId: r.id, servings: 6, reasons: ['why'] })
    expect(again).toMatchObject({ servings: 6, reasons: ['why'], status: 'planned' })
    const w = (await repos.plans.getWeek('2026-11-09'))!
    expect(w.entries.map((e) => `${e.day} ${e.slot}`)).toEqual(['2026-11-09 dinner', '2026-11-10 breakfast', '2026-11-10 dinner'])
    expect(w.entries[0]).toMatchObject({ recipeId: null, title: 'Takeaway' })
  })
  it('clears, locks and sets servings and status', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    const plan = await repos.plans.ensureWeek('2026-11-09')
    const e = await repos.plans.setEntry(plan.id, { day: '2026-11-09', recipeId: r.id, servings: 2 })
    await repos.plans.setLocked(e.id, true)
    await repos.plans.setServings(e.id, 5)
    await repos.plans.setStatus(e.id, 'cooked', 'ck1')
    expect((await repos.plans.entries(plan.id))[0]).toMatchObject({ locked: true, servings: 5, status: 'cooked', cookSessionId: 'ck1' })
    expect(await repos.plans.clearEntry(plan.id, '2026-11-09')).toBe(true)
    expect(await repos.plans.entries(plan.id)).toEqual([])
    expect(await repos.plans.clearEntry(plan.id, '2026-11-09')).toBe(false)
  })
  it('moves a meal and swaps when the target is taken', async () => {
    const { repos } = await setup()
    const a = await repos.recipes.create(PANCAKES)
    const b = await repos.recipes.create(RAMEN)
    const plan = await repos.plans.ensureWeek('2026-11-09')
    const ea = await repos.plans.setEntry(plan.id, { day: '2026-11-09', recipeId: a.id, servings: 2 })
    await repos.plans.setEntry(plan.id, { day: '2026-11-10', recipeId: b.id, servings: 3 })
    await repos.plans.move(ea.id, '2026-11-12')
    expect((await repos.plans.entries(plan.id)).map((e) => [e.day, e.recipeId])).toEqual([['2026-11-10', b.id], ['2026-11-12', a.id]])
    const eb = (await repos.plans.entries(plan.id))[0]
    await repos.plans.move(eb.id, '2026-11-12')
    expect((await repos.plans.entries(plan.id)).map((e) => [e.day, e.recipeId, e.servings])).toEqual([['2026-11-10', a.id, 2], ['2026-11-12', b.id, 3]])
  })
  it('replaceUnlocked keeps locked and cooked meals', async () => {
    const { repos } = await setup()
    const a = await repos.recipes.create(PANCAKES)
    const b = await repos.recipes.create(RAMEN)
    const plan = await repos.plans.ensureWeek('2026-11-09')
    const keep = await repos.plans.setEntry(plan.id, { day: '2026-11-09', recipeId: a.id, servings: 2 })
    await repos.plans.setLocked(keep.id, true)
    const cooked = await repos.plans.setEntry(plan.id, { day: '2026-11-10', recipeId: a.id, servings: 2 })
    await repos.plans.setStatus(cooked.id, 'cooked')
    await repos.plans.setEntry(plan.id, { day: '2026-11-11', recipeId: a.id, servings: 2 })
    const out = await repos.plans.replaceUnlocked(plan.id, [
      { day: '2026-11-09', recipeId: b.id, servings: 2 }, // slot is locked: ignored
      { day: '2026-11-10', recipeId: b.id, servings: 2 }, // slot is cooked: ignored
      { day: '2026-11-11', recipeId: b.id, servings: 4 },
      { day: '2026-11-12', recipeId: b.id, servings: 4 },
    ])
    expect(out.map((e) => [e.day, e.recipeId === a.id ? 'a' : 'b', e.locked, e.status])).toEqual([
      ['2026-11-09', 'a', true, 'planned'], ['2026-11-10', 'a', false, 'cooked'], ['2026-11-11', 'b', false, 'planned'], ['2026-11-12', 'b', false, 'planned'],
    ])
  })
  it('lists recently planned recipes', async () => {
    const { repos } = await setup()
    const a = await repos.recipes.create(PANCAKES)
    const b = await repos.recipes.create(RAMEN)
    const plan = await repos.plans.ensureWeek('2026-11-09')
    await repos.plans.setEntry(plan.id, { day: '2026-11-09', recipeId: a.id, servings: 2 })
    await repos.plans.setEntry(plan.id, { day: '2026-10-01', recipeId: b.id, servings: 2 })
    expect(await repos.plans.recentRecipeIds('2026-11-01')).toEqual([a.id])
  })
})
