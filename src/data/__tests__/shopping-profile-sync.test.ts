// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { projectShoppingList } from '../../plan/shopping'
import { planned } from '../../plan/__tests__/helpers'
import { applyRemote, changedSince, SYNC_TABLES } from '../repo'
import { DEFAULT_SETTINGS } from '../types'
import { PANCAKES, setup } from './helpers'

const proj = (lines: string[]) => projectShoppingList([{ servings: 2, recipe: planned('a', 'A', 2, lines) }])

describe('shopping repo', () => {
  it('saves a projection grouped in order and reads it back', async () => {
    const { repos } = await setup()
    const list = await repos.shopping.saveProjection(proj(['200 g pasta', '2 tomatoes', '1 cup milk']), { name: 'Week' })
    expect(list.items.map((i) => [i.name, i.aisle])).toEqual([['Tomatoes', 'Produce'], ['Milk', 'Dairy & Eggs'], ['Pasta', 'Pantry']])
    expect(list.items.map((i) => i.position)).toEqual([0, 1, 2])
    expect(list.handoffId).toBeNull()
  })
  it('carries ticks over when the list is regenerated for the same plan', async () => {
    const { repos } = await setup()
    const plan = await repos.plans.ensureWeek('2026-11-09')
    const first = await repos.shopping.saveProjection(proj(['200 g pasta', '2 tomatoes']), { name: 'Week', planId: plan.id })
    const pasta = first.items.find((i) => i.itemKey === 'pasta')!
    await repos.shopping.setChecked(pasta.id, true)
    const second = await repos.shopping.saveProjection(proj(['400 g pasta', '1 cup milk']), { name: 'Week', planId: plan.id })
    expect(second.id).toBe(first.id)
    expect(second.items.map((i) => [i.itemKey, i.checked])).toEqual([['milk', false], ['pasta', true]])
    expect(second.items.find((i) => i.itemKey === 'pasta')?.quantity).toBe(400)
    expect(await repos.shopping.forPlan(plan.id)).toMatchObject({ id: first.id })
  })
  it('keeps the handoff record across regeneration', async () => {
    const { repos } = await setup()
    const plan = await repos.plans.ensureWeek('2026-11-09')
    const l = await repos.shopping.saveProjection(proj(['1 onion']), { name: 'W', planId: plan.id })
    await repos.shopping.markHandedOff(l.id, 'abc123', 5000)
    const again = await repos.shopping.saveProjection(proj(['2 onions']), { name: 'W', planId: plan.id })
    expect(again).toMatchObject({ handoffId: 'abc123', handedOffAt: 5000 })
  })
  it('adds manual items', async () => {
    const { repos } = await setup()
    const l = await repos.shopping.saveProjection(proj(['1 onion']), { name: 'W' })
    const m = await repos.shopping.addManual(l.id, 'Kitchen roll')
    expect(m).toMatchObject({ name: 'Kitchen roll', aisle: 'Other', position: 1 })
    expect((await repos.shopping.get(l.id))?.items).toHaveLength(2)
  })
})

describe('profile and settings', () => {
  it('has defaults', async () => {
    const { repos } = await setup()
    expect(await repos.profile.getSettings()).toEqual(DEFAULT_SETTINGS)
    expect(await repos.profile.getProfile()).toMatchObject({ householdSize: 2, diets: [], cuisines: {} })
  })
  it('saves and merges', async () => {
    const { repos } = await setup()
    await repos.profile.saveProfile({ name: 'Ana', diets: ['vegetarian'] })
    const p = await repos.profile.saveProfile({ allergens: ['peanut'], cuisines: { thai: 2 } })
    expect(p).toMatchObject({ name: 'Ana', diets: ['vegetarian'], allergens: ['peanut'], cuisines: { thai: 2 } })
    const s = await repos.profile.saveSettings({ unitSystem: 'us', weekStartsOn: 0 })
    expect(s).toMatchObject({ unitSystem: 'us', weekStartsOn: 0, assumeStaples: true })
    await repos.profile.saveSettings({ assumeStaples: false })
    expect((await repos.profile.getSettings()).unitSystem).toBe('us')
  })
  it('ignores unknown settings', async () => {
    const { repos, db } = await setup()
    await repos.profile.saveSettings({ nonsense: 1 } as never)
    expect(await db.all('SELECT * FROM setting')).toEqual([])
  })
  it('stores aisle overrides by item key', async () => {
    const { repos } = await setup()
    await repos.profile.setAisle('Oat Milk', 'Dairy & Eggs')
    await repos.profile.setAisle('kombucha', 'Beverages', 'fridge')
    expect(await repos.profile.aisleOverrides()).toEqual({ 'oat milk': { aisle: 'Dairy & Eggs' }, kombucha: { aisle: 'Beverages', shelf: 'fridge' } })
  })
})

describe('sync primitives', () => {
  it('changedSince returns changed rows including tombstones', async () => {
    const { repos, db, clock } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    const cursor = clock.get()
    const before = await changedSince({ db, now: () => 0 }, cursor)
    expect(before).toEqual({})
    await repos.recipes.setFavorite(r.id, true)
    await repos.recipes.remove(r.id)
    const after = await changedSince({ db, now: () => 0 }, cursor)
    expect(Object.keys(after).sort()).toEqual(['recipe', 'recipe_ingredient', 'recipe_step', 'recipe_tag'])
    expect(after.recipe[0]).toMatchObject({ id: r.id, deleted: 1 })
  })
  it('knows every table that carries data', async () => {
    const { db } = await setup()
    const tables = (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).map((t) => t.name).sort()
    expect([...SYNC_TABLES].sort()).toEqual(tables)
  })
  it('applyRemote is last-writer-wins', async () => {
    const a = await setup()
    const b = await setup()
    const r = await a.repos.recipes.create(PANCAKES)
    const rows = (await changedSince({ db: a.db, now: () => 0 }, 0)) as Record<string, Record<string, never>[]>
    for (const t of ['recipe', 'recipe_ingredient', 'recipe_step', 'recipe_tag'] as const) expect(await applyRemote({ db: b.db, now: () => 0 }, t, rows[t])).toBe(rows[t].length)
    expect(await b.repos.recipes.get(r.id)).toEqual(await a.repos.recipes.get(r.id))
    // an older copy loses, a newer one wins
    expect(await applyRemote({ db: b.db, now: () => 0 }, 'recipe', [{ ...rows.recipe[0], title: 'Old', updated_at: 1 } as never])).toBe(0)
    expect(await applyRemote({ db: b.db, now: () => 0 }, 'recipe', [{ ...rows.recipe[0], title: 'New', updated_at: 9e15 } as never])).toBe(1)
    expect((await b.repos.recipes.get(r.id))?.title).toBe('New')
    // a remote delete removes it
    await applyRemote({ db: b.db, now: () => 0 }, 'recipe', [{ ...rows.recipe[0], deleted: 1, updated_at: 9e15 + 1 } as never])
    expect(await b.repos.recipes.get(r.id)).toBeNull()
  })
})

describe('two devices that each write on their own', () => {
  const pull = async (from: Awaited<ReturnType<typeof setup>>, to: Awaited<ReturnType<typeof setup>>) => {
    const ctxOf = (s: Awaited<ReturnType<typeof setup>>) => ({ db: s.db, now: s.now })
    const changes = await changedSince(ctxOf(from), 0)
    for (const [t, rows] of Object.entries(changes)) await applyRemote(ctxOf(to), t as (typeof SYNC_TABLES)[number], rows)
  }
  it('converges when both devices create the same week', async () => {
    const a = await setup()
    const b = await setup(1_700_000_500_000)
    await a.repos.plans.ensureWeek('2026-11-02')
    await b.repos.plans.ensureWeek('2026-11-02')
    await pull(b, a)
    await pull(a, b)
    for (const s of [a, b]) {
      const rows = await s.db.all('SELECT id FROM meal_plan WHERE deleted=0')
      expect(rows).toHaveLength(1)
    }
  })
  it('converges when both devices import the same external recipe', async () => {
    const a = await setup()
    const b = await setup(1_700_000_500_000)
    const input = { title: 'Paprika Soup', source: 'paprika', externalId: 'UID-1', servings: 2, ingredients: [{ line: '1 onion' }], steps: [{ text: 'Cook.' }] }
    await a.repos.recipes.create(input)
    await b.repos.recipes.create(input)
    await pull(b, a)
    await pull(a, b)
    for (const s of [a, b]) expect(await s.db.all('SELECT id FROM recipe WHERE deleted=0')).toHaveLength(1)
  })
})
