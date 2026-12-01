// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { PANCAKES, RAMEN, setup } from './helpers'

describe('recipe repo', () => {
  it('creates a recipe with parsed ingredients, timers in steps and tags', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    expect(r.title).toBe('Fluffy Pancakes')
    expect(r.servings).toBe(4)
    expect(r.tags).toEqual(['breakfast', 'quick'])
    expect(r.ingredients).toHaveLength(7)
    expect(r.ingredients[0]).toMatchObject({ quantity: 190, unit: 'g', itemKey: 'flour', position: 0, raw: '190 g plain flour' })
    expect(r.ingredients[5]).toMatchObject({ itemKey: 'butter', prep: 'melted' })
    expect(r.ingredients[6].group).toBe('Pinch')
    expect(r.steps[2].timers).toEqual([{ label: 'cook', seconds: 120, secondsMax: 180 }])
    expect(r.favorite).toBe(false)
    expect(r.cookCount).toBe(0)
  })

  it('round-trips through get', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    expect(await repos.recipes.get(r.id)).toEqual(r)
    expect(await repos.recipes.get('missing')).toBeNull()
  })

  it('lists, searches by title, tag, cuisine, ingredient and time', async () => {
    const { repos } = await setup()
    await repos.recipes.create(PANCAKES)
    await repos.recipes.create(RAMEN)
    expect((await repos.recipes.list()).map((r) => r.title).sort()).toEqual(['Fluffy Pancakes', 'Miso Ramen'])
    expect((await repos.recipes.list({ search: 'pancake' })).map((r) => r.title)).toEqual(['Fluffy Pancakes'])
    expect((await repos.recipes.list({ search: 'MISO' })).map((r) => r.title)).toEqual(['Miso Ramen'])
    expect((await repos.recipes.list({ search: 'flour' })).map((r) => r.title)).toEqual(['Fluffy Pancakes'])
    expect((await repos.recipes.list({ search: 'green onion' })).map((r) => r.title)).toEqual(['Miso Ramen'])
    expect((await repos.recipes.list({ search: 'eggs' })).map((r) => r.title).sort()).toEqual(['Fluffy Pancakes', 'Miso Ramen'])
    expect((await repos.recipes.list({ tag: 'soup' })).map((r) => r.title)).toEqual(['Miso Ramen'])
    expect((await repos.recipes.list({ cuisine: 'american' })).map((r) => r.title)).toEqual(['Fluffy Pancakes'])
    expect((await repos.recipes.list({ maxMinutes: 30 })).map((r) => r.title)).toEqual(['Fluffy Pancakes'])
    expect(await repos.recipes.list({ search: 'zzz' })).toEqual([])
    expect((await repos.recipes.list({ order: 'title' })).map((r) => r.title)).toEqual(['Fluffy Pancakes', 'Miso Ramen'])
    expect((await repos.recipes.list({ order: 'quick' })).map((r) => r.title)).toEqual(['Fluffy Pancakes', 'Miso Ramen'])
    expect(await repos.recipes.list({ limit: 1 })).toHaveLength(1)
    expect(await repos.recipes.count()).toBe(2)
  })

  it('search treats LIKE wildcards as plain text', async () => {
    const { repos } = await setup()
    await repos.recipes.create(PANCAKES)
    expect(await repos.recipes.list({ search: "' OR 1=1 --" })).toEqual([])
  })

  it('updates scalar fields and replaces children only when given', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    const u = (await repos.recipes.update(r.id, { title: 'Pancakes', servings: 6 }))!
    expect(u.title).toBe('Pancakes')
    expect(u.servings).toBe(6)
    expect(u.cuisine).toBe('American')
    expect(u.ingredients).toHaveLength(7)
    expect(u.steps).toHaveLength(3)
    const v = (await repos.recipes.update(r.id, { ingredients: [{ line: '2 cups flour' }], tags: ['x'] }))!
    expect(v.ingredients).toHaveLength(1)
    expect(v.tags).toEqual(['x'])
    expect(v.steps).toHaveLength(3)
    expect(await repos.recipes.update('missing', { title: 'x' })).toBeNull()
  })

  it('soft-deletes with children and keeps tombstones for sync', async () => {
    const { repos, db } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    expect(await repos.recipes.remove(r.id)).toMatchObject({ id: r.id })
    expect(await repos.recipes.get(r.id)).toBeNull()
    expect(await repos.recipes.list()).toEqual([])
    expect(await repos.recipes.remove(r.id)).toBeNull()
    expect((await db.all('SELECT * FROM recipe_ingredient WHERE deleted=0')).length).toBe(0)
    expect((await db.all('SELECT * FROM recipe_ingredient')).length).toBe(7)
  })

  it('favourites, rating, cooked bookkeeping', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    await repos.recipes.setFavorite(r.id, true)
    await repos.recipes.setRating(r.id, 4)
    await repos.recipes.recordCooked(r.id, 5000, { wouldCookAgain: true })
    await repos.recipes.recordCooked(r.id, 9000, {})
    const g = (await repos.recipes.get(r.id))!
    expect(g).toMatchObject({ favorite: true, rating: 4, cookCount: 2, lastCookedAt: 9000, wouldCookAgain: true })
    expect((await repos.recipes.list({ favorite: true })).map((x) => x.id)).toEqual([r.id])
  })

  it('setWouldCookAgain sets, clears and survives a later cook', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    await repos.recipes.setWouldCookAgain(r.id, false)
    expect((await repos.recipes.get(r.id))?.wouldCookAgain).toBe(false)
    await repos.recipes.recordCooked(r.id, 5000, {}) // a neutral finish keeps "not again"
    expect((await repos.recipes.get(r.id))?.wouldCookAgain).toBe(false)
    await repos.recipes.setWouldCookAgain(r.id, true)
    expect((await repos.recipes.get(r.id))?.wouldCookAgain).toBe(true)
    await repos.recipes.setWouldCookAgain(r.id, null)
    expect((await repos.recipes.get(r.id))?.wouldCookAgain).toBeNull()
  })

  it('keeps notes newest first', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create(PANCAKES)
    await repos.recipes.addNote(r.id, 'less sugar', 1000)
    await repos.recipes.addNote(r.id, 'more milk', 2000)
    expect((await repos.recipes.notes(r.id)).map((n) => n.text)).toEqual(['more milk', 'less sugar'])
  })

  it('counts tags', async () => {
    const { repos } = await setup()
    await repos.recipes.create(PANCAKES)
    await repos.recipes.create({ ...RAMEN, tags: ['quick', 'soup'] })
    expect(await repos.recipes.allTags()).toEqual([{ tag: 'quick', count: 2 }, { tag: 'breakfast', count: 1 }, { tag: 'soup', count: 1 }])
  })

  it('finds earlier imports', async () => {
    const { repos } = await setup()
    await repos.recipes.create({ ...PANCAKES, source: 'paprika', externalId: 'uid-1' })
    await repos.recipes.create({ ...RAMEN, source: 'jsonld', sourceUrl: 'https://x.test/ramen' })
    await repos.recipes.create({ title: 'Plain', source: 'text', servings: 2 })
    expect(await repos.recipes.findImported('paprika', 'uid-1', null, 'whatever')).not.toBeNull()
    expect(await repos.recipes.findImported('paprika', 'uid-2', null, 'x')).toBeNull()
    expect(await repos.recipes.findImported('jsonld', null, 'https://x.test/ramen', 'x')).not.toBeNull()
    expect(await repos.recipes.findImported('text', null, null, 'plain')).not.toBeNull()
  })

  it('all() returns full recipes', async () => {
    const { repos } = await setup()
    await repos.recipes.create(PANCAKES)
    const all = await repos.recipes.all()
    expect(all[0].ingredients).toHaveLength(7)
  })

  it('skips blank ingredient and step lines', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create({ title: 'T', ingredients: [{ line: '' }, { line: '  ' }, { line: '1 egg' }], steps: [{ text: ' ' }, { text: 'Do it.' }] })
    expect(r.ingredients).toHaveLength(1)
    expect(r.steps).toHaveLength(1)
  })
})
