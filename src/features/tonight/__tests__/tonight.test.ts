// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import { addDays } from '../../../plan/dates'
import { addUseUp } from '../useUpChips'
import { loadTonight, minutesOf, selectPick, STALE_SESSION_MS, type TonightData } from '../tonight'

const TODAY = '2026-11-20' // Friday
const NOW = new Date(2026, 10, 20, 17, 52).getTime()
const WEEK = '2026-11-16'

type Normal = Extract<TonightData, { state: 'normal' }>
const normal = (d: TonightData): Normal => {
  expect(d.state).toBe('normal')
  return d as Normal
}

// alphabetical, so the first is the pick when every score ties
const NAMES = ['Aubergine bake', 'Bean chilli', 'Cod pie', 'Dal', 'Egg curry', 'Fish stew', 'Gnocchi', 'Hash', 'Idli']

const dish = (title: string, o: Record<string, unknown> = {}) => ({
  title, servings: 2, totalSec: 1800,
  ingredients: [{ line: '500 g chicken thigh' }, { line: '1 onion' }, { line: '400 ml coconut milk' }],
  steps: [{ text: 'Chop the onion into rings. Pat dry.' }, { text: 'Cook everything for 15 minutes.' }],
  ...o,
})

async function library(n: number) {
  const s = await setup(NOW - 10 * 86_400_000)
  const ids: string[] = []
  for (let i = 0; i < n; i++) ids.push((await s.repos.recipes.create(dish(NAMES[i]))).id)
  return { ...s, ids }
}

describe('first run and the library', () => {
  it('is first-run with no recipes', async () => {
    const { repos } = await setup()
    expect(await loadTonight(repos, { today: TODAY, now: NOW })).toEqual({ state: 'first-run' })
  })
  it('picks the one recipe and has no alternates', async () => {
    const { repos } = await library(1)
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.pick.title).toBe(NAMES[0])
    expect(d.alternates).toEqual([])
    expect(d.few).toBe(true)
  })
  it('gives the pick its cells and a slab line that names the first step', async () => {
    const { repos } = await library(1)
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.pick).toMatchObject({ minutes: 30, steps: 2, ingredients: 3, firstStep: 'First, chop the onion into rings' })
  })
  it('uses the title when the recipe has no steps and a dash for no time', async () => {
    const { repos } = await setup()
    await repos.recipes.create({ title: 'Toast', ingredients: [{ line: '2 slices bread' }] })
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.pick).toMatchObject({ firstStep: 'Toast', minutes: null, steps: 0 })
    expect(minutesOf({ totalSec: null, prepSec: 600, cookSec: 900 })).toBe(25)
    expect(minutesOf({ totalSec: null, prepSec: null, cookSec: null })).toBeNull()
  })
  it('lists up to four alternates, as many as exist, and flags below 8 recipes', async () => {
    const { repos } = await library(3)
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.alternates).toHaveLength(2)
    expect(d.few).toBe(true)
    const big = await library(9)
    const d2 = normal(await loadTonight(big.repos, { today: TODAY, now: NOW }))
    expect(d2.alternates).toHaveLength(4)
    expect(d2.few).toBe(false)
    expect(new Set([d2.pick.recipeId, ...d2.alternates.map((a) => a.recipeId)]).size).toBe(5)
  })
  it('swaps the pick with an alternate in place', async () => {
    const { repos } = await library(4)
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    const second = d.alternates[1]
    const sw = selectPick(d, second.recipeId)
    expect(sw.pick.recipeId).toBe(second.recipeId)
    expect(sw.alternates[1].recipeId).toBe(d.pick.recipeId)
    expect(sw.alternates).toHaveLength(d.alternates.length)
    expect(selectPick(d, 'nope')).toBe(d)
  })
})

describe('what is left out', () => {
  it('drops a "don\'t suggest again" recipe without counting it', async () => {
    const { repos, ids } = await library(3)
    await repos.recipes.setWouldCookAgain(ids[0], false)
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect([d.pick.recipeId, ...d.alternates.map((a) => a.recipeId)]).not.toContain(ids[0])
    expect(d.excludedCount).toBe(0)
  })
  it('counts the recipes left out by food settings', async () => {
    const { repos } = await library(3)
    await repos.recipes.create(dish('Mushroom thing', { ingredients: [{ line: '200 g mushrooms' }] }))
    await repos.profile.saveProfile({ allergens: ['mushrooms'] })
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.excludedCount).toBe(1)
    expect([d.pick.title, ...d.alternates.map((a) => a.title)]).not.toContain('Mushroom thing')
  })
  it('says so when every recipe is left out', async () => {
    const { repos } = await setup()
    await repos.recipes.create(dish('Chicken soup'))
    await repos.profile.saveProfile({ allergens: ['chicken'] })
    expect(await loadTonight(repos, { today: TODAY, now: NOW })).toEqual({ state: 'all-excluded', excludedCount: 1 })
  })
})

describe('the planned dinner', () => {
  it("wins as the pick and hands its entry to Cook", async () => {
    const { repos, ids } = await library(4)
    const plan = await repos.plans.ensureWeek(WEEK)
    const entry = await repos.plans.setEntry(plan.id, { day: TODAY, recipeId: ids[3], servings: 2 })
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.pick.recipeId).toBe(ids[3])
    expect(d.pick.entryId).toBe(entry.id)
    expect(d.alternates.map((a) => a.recipeId)).not.toContain(ids[3])
    expect(d.alternates.every((a) => a.entryId === null)).toBe(true)
  })
  it('does not when it is for another day or already cooked', async () => {
    const { repos, ids } = await library(4)
    const plan = await repos.plans.ensureWeek(WEEK)
    await repos.plans.setEntry(plan.id, { day: addDays(TODAY, 1), recipeId: ids[3], servings: 2 })
    const cooked = await repos.plans.setEntry(plan.id, { day: TODAY, recipeId: ids[2], servings: 2 })
    await repos.plans.setStatus(cooked.id, 'cooked')
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.pick.entryId).toBeNull()
  })
})

describe('reasons', () => {
  it('say what the pick uses from Use up, and never a score', async () => {
    const { repos } = await library(2)
    await addUseUp(repos, 'chicken', TODAY)
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.pick.reason).toMatch(/^Uses your chicken/)
    expect(d.pick.reason.split(' · ').length).toBeLessThanOrEqual(3)
    expect(d.alternates[0].altReason.split(' · ').length).toBeLessThanOrEqual(2)
    expect(d.pick.reason + d.alternates[0].altReason).not.toMatch(/score|best|rank/i)
    expect(d.useUp.map((c) => c.label)).toEqual(['chicken · till Sun'])
  })
})

describe('an open cook session', () => {
  it('takes Tonight over within 12 hours', async () => {
    const { repos, ids } = await library(3)
    const s = await repos.cook.start({ recipeId: ids[1], startedAt: NOW - 3_600_000 })
    await repos.cook.beginCooking(s.id)
    await repos.cook.nextStep(s.id)
    const t = await repos.cook.startTimer({ sessionId: s.id, stepPosition: 1, label: 'simmer', durationSec: 900, at: NOW - 60_000 })
    const d = await loadTonight(repos, { today: TODAY, now: NOW })
    expect(d.state).toBe('cooking')
    if (d.state !== 'cooking') return
    expect(d.cooking).toMatchObject({ recipeId: ids[1], title: NAMES[1], stepCount: 2, now: 'Cook everything', next: null })
    expect(d.cooking.session.currentStep).toBe(1)
    expect(d.cooking.timers.map((x) => x.id)).toEqual([t.id])
  })
  it('in Prep it names the first step as what comes next', async () => {
    const { repos, ids } = await library(1)
    await repos.cook.start({ recipeId: ids[0], startedAt: NOW - 1000 })
    const d = await loadTonight(repos, { today: TODAY, now: NOW })
    if (d.state !== 'cooking') throw new Error('expected cooking')
    expect(d.cooking.now).toBeNull()
    expect(d.cooking.next).toBe('Chop the onion into rings')
  })
  it('does not take over after 12 hours: the normal state shows with a quiet row to stop it', async () => {
    const { repos, ids } = await library(2)
    const s = await repos.cook.start({ recipeId: ids[0], startedAt: NOW - STALE_SESSION_MS - 1000 })
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.stale).toEqual({ sessionId: s.id, title: NAMES[0] })
    const fresh = await repos.cook.start({ recipeId: ids[0] })
    expect(fresh.id).toBe(s.id)
  })
  it('stops an open session whose recipe was deleted', async () => {
    const { repos, ids } = await library(2)
    const s = await repos.cook.start({ recipeId: ids[0], startedAt: NOW - 1000 })
    await repos.recipes.remove(ids[0])
    const d = normal(await loadTonight(repos, { today: TODAY, now: NOW }))
    expect(d.stale).toBeNull()
    expect((await repos.cook.get(s.id))?.phase).toBe('abandoned')
  })
})
