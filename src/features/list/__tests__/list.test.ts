// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import { sendWeekToPantri } from '../../../flock/send'
import type { PantriLink } from '../../../flock/link.types'
import { addByHand, openList } from '../listData'
import { forDaysText, handoffChoice, listText, sections, tickedCount, toGet } from '../listModel'

const WEEK = '2026-11-16'
const TODAY = '2026-11-20'
const DAYS = ['2026-11-21', '2026-11-22']

async function world() {
  const t = await setup()
  await t.repos.profile.saveSettings({ assumeStaples: false, unitSystem: 'metric' })
  const a = await t.repos.recipes.create({ title: 'Pancakes', servings: 2, ingredients: [{ line: '200 g flour' }, { line: '2 eggs' }, { line: '1 onion' }], steps: [{ text: 'x' }] })
  const b = await t.repos.recipes.create({ title: 'Bread', servings: 2, ingredients: [{ line: '300 g flour' }, { line: '1 cup milk' }, { line: '1 onion' }], steps: [{ text: 'x' }] })
  const p = await t.repos.plans.ensureWeek(WEEK, 2)
  await t.repos.plans.setEntry(p.id, { day: DAYS[0], recipeId: a.id, servings: 2, locked: true })
  await t.repos.plans.setEntry(p.id, { day: DAYS[1], recipeId: b.id, servings: 2, locked: true })
  return { ...t, plan: p, a, b }
}

const open = (repos: Awaited<ReturnType<typeof world>>['repos'], days: readonly string[] = DAYS) => openList(repos, { weekStart: WEEK, days, today: TODAY })

describe('the shopping list', () => {
  it('merges the amounts of the week\'s recipes into one line each', async () => {
    const { repos } = await world()
    const list = (await open(repos))!
    const flour = list.items.filter((i) => i.itemKey === 'flour')
    expect(flour).toHaveLength(1)
    expect(flour[0].quantity).toBe(500)
    expect(list.items.filter((i) => i.itemKey === 'onion')[0].quantity).toBe(2)
    expect(await openList(repos, { weekStart: '2030-01-07', days: DAYS, today: TODAY })).toBeNull()
  })

  it('ticks a line off and keeps the tick when the list is opened again', async () => {
    const { repos } = await world()
    const first = (await open(repos))!
    const flour = first.items.find((i) => i.itemKey === 'flour')!
    await repos.shopping.setChecked(flour.id, true)
    const again = (await open(repos))!
    expect(again.id).toBe(first.id)
    expect(again.items.find((i) => i.itemKey === 'flour')?.checked).toBe(true)
    expect(toGet(again.items)).toBe(first.items.length - 1)
    expect(tickedCount(again.items)).toBe(1)
  })

  it('adds a line by hand, in a fitting aisle, and keeps it when the list is refreshed', async () => {
    const { repos } = await world()
    const list = (await open(repos))!
    expect(await addByHand(repos, list.id, '  ')).toBe(false)
    expect(await addByHand(repos, list.id, 'kitchen  roll')).toBe(true)
    const again = (await open(repos))!
    const mine = again.items.find((i) => i.name === 'kitchen roll')!
    expect(mine.aisle).toBe('Other')
    expect(again.items.length).toBe(list.items.length + 1)
    await addByHand(repos, list.id, 'Butter')
    expect((await open(repos))!.items.find((i) => i.name === 'Butter')?.aisle).toBe('Dairy & Eggs')
  })

  it('clears what is ticked and does not bring it back when the list is opened again', async () => {
    const { repos } = await world()
    const list = (await open(repos))!
    await addByHand(repos, list.id, 'kitchen roll')
    const withHand = (await open(repos))!
    await repos.shopping.setChecked(withHand.items.find((i) => i.itemKey === 'flour')!.id, true)
    await repos.shopping.setChecked(withHand.items.find((i) => i.name === 'kitchen roll')!.id, true)
    expect(await repos.shopping.clearChecked(list.id)).toBe(2)
    const after = (await open(repos))!
    expect(after.items.find((i) => i.itemKey === 'flour')).toBeUndefined()
    expect(after.items.find((i) => i.name === 'kitchen roll')).toBeUndefined()
    expect(after.items.length).toBe(list.items.length - 1)
  })

  it('brings a cleared line back when the week needs more of it', async () => {
    const { repos, plan, b } = await world()
    const list = (await open(repos))!
    await repos.shopping.setChecked(list.items.find((i) => i.itemKey === 'flour')!.id, true)
    await repos.shopping.clearChecked(list.id)
    await repos.plans.setEntry(plan.id, { day: '2026-11-23', recipeId: b.id, servings: 2, locked: true })
    const more = (await open(repos, [...DAYS, '2026-11-23']))!
    const flour = more.items.find((i) => i.itemKey === 'flour')!
    expect(flour.quantity).toBe(800)
    expect(flour.checked).toBe(false)
  })

  it('keeps a cleared line cleared when the week needs less of it (a dinner was cooked)', async () => {
    const { repos } = await world()
    const list = (await open(repos))!
    await repos.shopping.setChecked(list.items.find((i) => i.itemKey === 'flour')!.id, true)
    await repos.shopping.clearChecked(list.id)
    const less = (await open(repos, [DAYS[1]]))!
    expect(less.items.find((i) => i.itemKey === 'flour')).toBeUndefined()
  })

  it('brings a cleared merged line (no single amount) back when its amounts change', async () => {
    const { repos, plan } = await world()
    const lonely = await repos.recipes.create({ title: 'Salad', servings: 2, ingredients: [{ line: '1 cup mystery grain' }], steps: [{ text: 'x' }] })
    const other = await repos.recipes.create({ title: 'Pilaf', servings: 2, ingredients: [{ line: '200 g mystery grain' }], steps: [{ text: 'x' }] })
    await repos.plans.setEntry(plan.id, { day: '2026-11-23', recipeId: lonely.id, servings: 2, locked: true })
    await repos.plans.setEntry(plan.id, { day: '2026-11-24', recipeId: other.id, servings: 2, locked: true })
    const days = [...DAYS, '2026-11-23', '2026-11-24']
    const list = (await open(repos, days))!
    const grain = list.items.find((i) => /mystery grain/i.test(i.name))!
    expect(grain.quantity).toBeNull()
    await repos.shopping.setChecked(grain.id, true)
    await repos.shopping.clearChecked(list.id)
    expect((await open(repos, days))!.items.find((i) => /mystery grain/i.test(i.name))).toBeUndefined()
    await repos.plans.setEntry(plan.id, { day: '2026-11-25', recipeId: other.id, servings: 2, locked: true })
    expect((await open(repos, [...days, '2026-11-25']))!.items.find((i) => /mystery grain/i.test(i.name))).toBeDefined()
  })

  it('groups by aisle in store order and shares only what is still to buy', async () => {
    const { repos } = await world()
    const list = (await open(repos))!
    const names = sections(list.items).map((s) => s.title)
    expect(names.indexOf('Produce')).toBeLessThan(names.indexOf('Dairy & eggs'))
    expect(names.indexOf('Dairy & eggs')).toBeLessThan(names.indexOf('Cupboard'))
    await repos.shopping.setChecked(list.items.find((i) => i.itemKey === 'flour')!.id, true)
    const text = listText((await open(repos))!.items)
    expect(text).not.toMatch(/flour/i)
    expect(text).toMatch(/2 onions/)
    expect(forDaysText(DAYS)).toBe('For Sat and Sun')
    expect(forDaysText(['2026-11-21'])).toBe('For Sat')
    expect(forDaysText(['2026-11-21', '2026-11-22', '2026-11-23'])).toBe('For 3 dinners')
  })
})

describe('the Pantri choice', () => {
  it('offers Send to Pantri when Pantri is installed and only the quiet line when it is not', () => {
    expect(handoffChoice(true)).toEqual({ kind: 'send', label: 'Send to Pantri' })
    expect(handoffChoice(false)).toEqual({ kind: 'about', label: 'About Pantri' })
  })

  it('hands over the week through the stock-aware send, leaving out what the pantry already has', async () => {
    const { repos } = await world()
    await repos.pantry.add({ name: 'flour', quantity: 2000, unit: 'g' })
    const sent: string[] = []
    const link: PantriLink = { installed: async () => true, send: async (json) => (sent.push(json), 'delivered') }
    const r = await sendWeekToPantri({ repos, link }, { weekStart: WEEK, days: DAYS, today: TODAY, now: 1 })
    expect(r.status).toBe('sent')
    const names = (JSON.parse(sent[0]).input.items as Array<{ name: string }>).map((i) => i.name)
    expect(names).not.toContain('Flour')
    expect(names).toContain('Eggs')
  })
  it('sends what is still to buy: not the ticked or cleared lines, and the lines added by hand', async () => {
    const { repos } = await world()
    const list = (await open(repos))!
    await repos.shopping.setChecked(list.items.find((i) => i.itemKey === 'flour')!.id, true)
    await repos.shopping.setChecked(list.items.find((i) => i.itemKey === 'egg' || i.itemKey === 'eggs')!.id, true)
    await repos.shopping.clearChecked(list.id)
    await repos.shopping.setChecked(list.items.find((i) => i.itemKey === 'onion')!.id, true)
    await addByHand(repos, list.id, 'kitchen roll')
    const sent: string[] = []
    const link: PantriLink = { installed: async () => true, send: async (json) => (sent.push(json), 'delivered') }
    expect((await sendWeekToPantri({ repos, link }, { weekStart: WEEK, days: DAYS, today: TODAY, now: 1 })).status).toBe('sent')
    const items = JSON.parse(sent[0]).input.items as Array<{ name: string; note?: string }>
    const names = items.map((i) => i.name)
    expect(names).toContain('kitchen roll')
    expect(names).toContain('Milk')
    expect(names).not.toContain('Flour')
    expect(names).not.toContain('Eggs')
    expect(names).not.toContain('Onions')
    expect(items.find((i) => i.name === 'kitchen roll')?.note).toBeUndefined()
  })
})
