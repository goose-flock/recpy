// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import type { MealPlan, PlanEntry } from '../../../data/types'
import { shoppingForWeek } from '../../../plan/service'
import { lineCount, listToText } from '../shareText'
import { daysBefore, isEatingOut, noRecipesView, shareTitle, shopSlabText, weekHeader, weekModel } from '../weekModel'
import { shoppingForDays } from '../weekData'

const WEEK = '2026-11-16' // Monday
const TODAY = '2026-11-20' // Friday

const entry = (day: string, p: Partial<PlanEntry> = {}): PlanEntry => ({
  id: `p1:${day}:dinner`, planId: 'p1', day, slot: 'dinner', recipeId: 'r1', title: null, servings: 2, locked: true, status: 'planned', reasons: [], cookSessionId: null, ...p,
})
const plan = (entries: PlanEntry[]): MealPlan => ({ id: 'p1', weekStart: WEEK, name: null, defaultServings: 2, entries })
const TITLES = { r1: 'Lemon pasta with peas', r2: 'Chicken coconut curry', r3: 'Salmon traybake' }

describe('weekModel: a sample week', () => {
  const p = plan([
    entry('2026-11-17', { recipeId: 'r1', status: 'cooked', cookSessionId: 's1' }),
    entry('2026-11-20', { recipeId: 'r2' }),
    entry('2026-11-21', { recipeId: 'r3' }),
  ])
  const m = weekModel({ weekStart: WEEK, today: TODAY, plan: p, titles: TITLES, cookedMinutes: { 'p1:2026-11-17:dinner': 20 } })
  it('draws the strip: cooked, ringed today, hollow planned, dashes for nothing', () => {
    expect(m.strip.map((d) => d.state)).toEqual(['none', 'done', 'none', 'none', 'now', 'planned', 'none'])
    expect(m.strip.map((d) => d.label)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S'])
    expect(m.strip.map((d) => d.sub)).toEqual(['16', '17', '18', '19', '20', '21', '22'])
    expect(m.strip.filter((d) => d.strong).map((d) => d.day)).toEqual([TODAY])
  })
  it('writes the header', () => {
    expect(m.header).toBe('WEEK · 16–22 NOV')
  })
  it('rows: entries in day order, then each empty day from today on', () => {
    expect(m.rows.map((r) => [r.weekday, r.title, r.right])).toEqual([
      ['TUE', 'Lemon pasta with peas', '20 min'],
      ['FRI', 'Chicken coconut curry', 'Tonight'],
      ['SAT', 'Salmon traybake', 'Planned'],
      ['SUN', 'Add a dinner', ''],
    ])
    expect(m.rows.map((r) => r.egg)).toEqual(['done', 'now', 'planned', 'none'])
    expect(m.rows[0].past).toBe(true)
    expect(m.rows[3].kind).toBe('empty')
  })
  it('a planned dinner says how many servings it uses; cooked and empty rows do not', () => {
    expect(m.rows.map((r) => r.servingsLine)).toEqual(['', '2 servings', '2 servings', ''])
  })
  it('past days with nothing are not rows; empty days from today on are the fill targets', () => {
    expect(m.rows.some((r) => r.day === '2026-11-16')).toBe(false)
    expect(m.emptyDays).toEqual(['2026-11-22'])
  })
  it('the shopping slab covers the planned dinners from today on, never a cooked one', () => {
    expect(m.shopDays).toEqual(['2026-11-20', '2026-11-21'])
  })
})

describe('weekModel: today on the shopping list', () => {
  it('leaves out today once it is cooked', () => {
    const m = weekModel({ weekStart: WEEK, today: TODAY, plan: plan([entry(TODAY, { recipeId: 'r2', status: 'cooked' }), entry('2026-11-21', { recipeId: 'r3' })]), titles: TITLES })
    expect(m.shopDays).toEqual(['2026-11-21'])
  })
})

describe('weekModel: other cases', () => {
  it('an empty week has a dash everywhere and an empty row for each day from today', () => {
    const m = weekModel({ weekStart: WEEK, today: TODAY, plan: null, titles: {} })
    expect(m.strip.every((d) => d.state === 'none')).toBe(true)
    expect(m.rows.map((r) => r.day)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22'])
    expect(m.shopDays).toEqual([])
  })
  it('next week lists all seven empty days; last week lists only entries', () => {
    expect(weekModel({ weekStart: '2026-11-23', today: TODAY, plan: null, titles: {} }).rows).toHaveLength(7)
    expect(weekModel({ weekStart: '2026-11-09', today: TODAY, plan: null, titles: {} }).rows).toHaveLength(0)
  })
  it('eating out reads "Out" and has no shopping', () => {
    const m = weekModel({ weekStart: WEEK, today: TODAY, plan: plan([entry('2026-11-21', { recipeId: null, title: 'Out' })]), titles: {} })
    expect(m.rows.find((r) => r.day === '2026-11-21')).toMatchObject({ title: 'Out', right: 'Out', out: true })
    expect(m.shopDays).toEqual([])
    expect(isEatingOut(entry('2026-11-21', { recipeId: null, title: 'out' }))).toBe(true)
  })
  it('a skipped dinner counts as empty', () => {
    const m = weekModel({ weekStart: WEEK, today: TODAY, plan: plan([entry('2026-11-21', { status: 'skipped' })]), titles: TITLES })
    expect(m.rows.find((r) => r.day === '2026-11-21')?.kind).toBe('empty')
  })
  it('a cooked dinner with no session shows "Cooked"', () => {
    const m = weekModel({ weekStart: WEEK, today: TODAY, plan: plan([entry('2026-11-18', { status: 'cooked' })]), titles: TITLES })
    expect(m.rows[0].right).toBe('Cooked')
  })
  it('weeks that start on Sunday begin with S', () => {
    const m = weekModel({ weekStart: '2026-11-15', today: TODAY, plan: null, titles: {} })
    expect(m.strip.map((d) => d.label)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    expect(m.header).toBe('WEEK · 15–21 NOV')
  })
  it('a week across two months', () => {
    expect(weekHeader('2026-11-30')).toBe('WEEK · 30 NOV–6 DEC')
  })
  it('daysBefore lists the days the fill must leave alone', () => {
    expect(daysBefore(WEEK, TODAY)).toEqual(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'])
    expect(daysBefore('2026-11-23', TODAY)).toEqual([])
  })
  it('share title', () => {
    expect(shareTitle(WEEK)).toBe('Recpy · week of 16 Nov')
  })
})

describe('shopSlabText', () => {
  it('names one day, two days, or a count', () => {
    expect(shopSlabText(['2026-11-21'], 8)).toBe('8 ingredients for Sat')
    expect(shopSlabText(['2026-11-21', '2026-11-22'], 12)).toBe('12 ingredients for Sat and Sun')
    expect(shopSlabText(['2026-11-21', '2026-11-22', '2026-11-23'], 20)).toBe('20 ingredients for 3 dinners')
    expect(shopSlabText(['2026-11-21'], 1)).toBe('1 ingredient for Sat')
    expect(shopSlabText(['2026-11-21'], 0)).toBe('Nothing to buy for Sat')
  })
})

describe('hand-placed dinners', () => {
  it('Add a dinner / Swap / Eating out save locked entries the fill never moves', async () => {
    const { repos } = await setup()
    const a = await repos.recipes.create({ title: 'A', servings: 2, ingredients: [{ line: '1 egg' }], steps: [{ text: 'x' }] })
    const b = await repos.recipes.create({ title: 'B', servings: 2, ingredients: [{ line: '1 leek' }], steps: [{ text: 'x' }] })
    const planRow = await repos.plans.ensureWeek(WEEK, 2)
    await repos.plans.setEntry(planRow.id, { day: '2026-11-21', recipeId: a.id, servings: 2, locked: true })
    await repos.plans.setEntry(planRow.id, { day: '2026-11-22', recipeId: null, title: 'Out', servings: 2, locked: true })
    await repos.plans.replaceUnlocked(planRow.id, [{ day: '2026-11-21', recipeId: b.id, servings: 2 }, { day: '2026-11-22', recipeId: b.id, servings: 2 }, { day: '2026-11-20', recipeId: b.id, servings: 2 }])
    const week = (await repos.plans.getWeek(WEEK))!
    expect(week.entries.find((e) => e.day === '2026-11-21')?.recipeId).toBe(a.id)
    expect(week.entries.find((e) => e.day === '2026-11-22')?.title).toBe('Out')
    expect(week.entries.find((e) => e.day === '2026-11-20')?.recipeId).toBe(b.id)
  })
})

describe('listToText and week-share.txt', () => {
  async function weekWith(lines: string[], opts: { assumeStaples?: boolean; unitSystem?: 'metric' | 'us' } = {}) {
    const t = await setup()
    await t.repos.profile.saveSettings({ assumeStaples: opts.assumeStaples ?? false, unitSystem: opts.unitSystem ?? 'metric' })
    const r = await t.repos.recipes.create({ title: 'Pie', servings: 2, ingredients: lines.map((line) => ({ line })), steps: [{ text: 'x' }] })
    const p = await t.repos.plans.ensureWeek(WEEK, 2)
    await t.repos.plans.setEntry(p.id, { day: '2026-11-21', recipeId: r.id, servings: 2, locked: true })
    return t
  }
  const fixture = readFileSync(join(__dirname, '..', '__fixtures__', 'week-share.txt'), 'utf8').trimEnd()

  it('matches week-share.txt (the four lines Pantri reads), in store order', async () => {
    const { repos } = await weekWith(['500 g flour', '2 onions', '1 bunch parsley, optional', 'salt'])
    const { projection } = await shoppingForWeek(repos, WEEK, { today: TODAY, save: false })
    expect(listToText(projection)).toBe(fixture)
    expect(fixture.split('\n').slice().sort()).toEqual(['1 bunch parsley (optional)', '2 onions', '500 g flour', 'salt'])
  })
  it('has amount first, a name alone when there is no amount, no headings, no staples', async () => {
    const { repos } = await weekWith(['2 tbsp olive oil', '3 cloves garlic', 'salt'], { assumeStaples: true })
    const { projection } = await shoppingForWeek(repos, WEEK, { today: TODAY, save: false })
    const text = listToText(projection)
    expect(text).not.toMatch(/^#|:$/m)
    expect(text.split('\n').every((l) => /^\S/.test(l))).toBe(true)
    expect(text).not.toMatch(/\bsalt\b/)
    expect(lineCount(projection)).toBe(text.split('\n').length)
  })
  it('puts a bare count in the plural ("2 onion" reads wrong)', async () => {
    const { repos } = await weekWith(['1 onion', '1 red pepper'])
    const p = await repos.plans.getWeek(WEEK)
    await repos.plans.setEntry(p!.id, { day: '2026-11-21', recipeId: p!.entries[0].recipeId, servings: 4, locked: true })
    const { projection } = await shoppingForWeek(repos, WEEK, { today: TODAY, save: false })
    expect(listToText(projection)).toMatch(/2 onions/)
  })
  it('follows the shopping units setting', async () => {
    const { repos } = await weekWith(['500 g flour'], { unitSystem: 'us' })
    const { projection } = await shoppingForWeek(repos, WEEK, { today: TODAY, save: false })
    expect(listToText(projection)).toMatch(/lb|oz/)
  })
  it('shoppingForDays reads only the days given', async () => {
    const { repos } = await weekWith(['500 g flour'])
    const b = await repos.recipes.create({ title: 'B', servings: 2, ingredients: [{ line: '2 leeks' }], steps: [{ text: 'x' }] })
    const p = (await repos.plans.getWeek(WEEK))!
    await repos.plans.setEntry(p.id, { day: '2026-11-22', recipeId: b.id, servings: 2, locked: true })
    const sat = await shoppingForDays(repos, WEEK, ['2026-11-21'], TODAY)
    expect(listToText(sat)).toBe('500 g flour')
    const both = await shoppingForDays(repos, WEEK, ['2026-11-21', '2026-11-22'], TODAY)
    expect(lineCount(both)).toBe(2)
    expect((await shoppingForDays(repos, WEEK, [], TODAY)).items).toEqual([])
  })
})

describe('noRecipesView: a week with no recipes', () => {
  const rowsOf = (entries: PlanEntry[]) => weekModel({ weekStart: WEEK, today: TODAY, plan: plan(entries), titles: TITLES, cookedMinutes: {} }).rows

  it('shows only the hint when nothing is planned', () => {
    expect(noRecipesView(0, rowsOf([]))).toEqual({ hint: true, rows: false })
  })

  it('still shows the rows when a leftover cooked entry is there, so it can be opened and cleared', () => {
    const cooked = entry('2026-11-18', { recipeId: null, title: 'Fluffy Pancakes', status: 'cooked', locked: false })
    const rows = rowsOf([cooked])
    expect(rows.some((r) => r.kind === 'entry' && r.entryId === cooked.id && r.title === 'Fluffy Pancakes')).toBe(true)
    expect(noRecipesView(0, rows)).toEqual({ hint: true, rows: true })
  })

  it('shows the rows and no hint once there are recipes, or while the count is still loading', () => {
    expect(noRecipesView(3, rowsOf([]))).toEqual({ hint: false, rows: true })
    expect(noRecipesView(null, rowsOf([]))).toEqual({ hint: false, rows: true })
  })
})
