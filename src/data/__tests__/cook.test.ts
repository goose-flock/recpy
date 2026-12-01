// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { PANCAKES, setup } from './helpers'

async function cooking() {
  const s = await setup()
  const recipe = await s.repos.recipes.create(PANCAKES)
  const plan = await s.repos.plans.ensureWeek('2026-11-09')
  const entry = await s.repos.plans.setEntry(plan.id, { day: '2026-11-09', recipeId: recipe.id, servings: 6 })
  return { ...s, recipe, plan, entry }
}

describe('cook sessions', () => {
  it('starts in prep with one row per step, using the planned servings', async () => {
    const { repos, recipe, entry } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id, entryId: entry.id })
    expect(s).toMatchObject({ phase: 'prep', currentStep: 0, servings: 6, entryId: entry.id })
    expect(s.steps).toHaveLength(3)
  })
  it('uses the recipe yield without an entry, or an explicit number', async () => {
    const { repos, recipe } = await cooking()
    const a = await repos.cook.start({ recipeId: recipe.id })
    expect(a.servings).toBe(4)
    await repos.cook.abandon(a.id)
    const b = await repos.cook.start({ recipeId: recipe.id, servings: 2 })
    expect(b.servings).toBe(2)
  })
  it('resumes the open session instead of starting a second one', async () => {
    const { repos, recipe } = await cooking()
    const a = await repos.cook.start({ recipeId: recipe.id })
    await repos.cook.beginCooking(a.id)
    await repos.cook.nextStep(a.id)
    const b = await repos.cook.start({ recipeId: recipe.id })
    expect(b.id).toBe(a.id)
    expect(b.currentStep).toBe(1)
    expect((await repos.cook.active())?.id).toBe(a.id)
  })
  it('fails for a recipe that does not exist', async () => {
    const { repos } = await cooking()
    await expect(repos.cook.start({ recipeId: 'nope' })).rejects.toThrow(/not found/)
  })
  it('walks the steps, marks them done, and stops at the last', async () => {
    const { repos, recipe } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id })
    await repos.cook.beginCooking(s.id)
    let cur = (await repos.cook.nextStep(s.id))!
    expect(cur.currentStep).toBe(1)
    expect(cur.steps[0].doneAt).not.toBeNull()
    cur = (await repos.cook.nextStep(s.id))!
    cur = (await repos.cook.nextStep(s.id))!
    expect(cur.currentStep).toBe(2)
    expect(cur.phase).toBe('cooking')
    expect(cur.steps.every((x) => x.doneAt !== null)).toBe(true)
    expect((await repos.cook.previousStep(s.id))?.currentStep).toBe(1)
    expect((await repos.cook.goToStep(s.id, 99))?.currentStep).toBe(2)
    expect((await repos.cook.goToStep(s.id, -4))?.currentStep).toBe(0)
  })
  it('skipping a step marks it skipped', async () => {
    const { repos, recipe } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id })
    const cur = (await repos.cook.skipStep(s.id))!
    expect(cur.steps[0]).toMatchObject({ skipped: true, doneAt: null })
    expect(cur.currentStep).toBe(1)
  })
  it('finishing records feedback on the session, recipe and plan entry', async () => {
    const { repos, recipe, entry } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id, entryId: entry.id })
    await repos.cook.addSubstitution(s.id, 'milk', 'oat milk')
    const done = (await repos.cook.finish(s.id, { rating: 5, wouldCookAgain: true, notes: 'good', skipped: [{ what: 'garnish' }], completedAt: 123456 }))!
    expect(done).toMatchObject({ phase: 'finished', rating: 5, wouldCookAgain: true, notes: 'good', completedAt: 123456, substitutions: [{ original: 'milk', replacement: 'oat milk' }], skipped: [{ what: 'garnish' }] })
    expect(await repos.recipes.get(recipe.id)).toMatchObject({ cookCount: 1, lastCookedAt: 123456, rating: 5, wouldCookAgain: true })
    expect((await repos.plans.entries(entry.planId))[0]).toMatchObject({ status: 'cooked', cookSessionId: s.id })
    expect(await repos.cook.active()).toBeNull()
    expect((await repos.cook.history(recipe.id)).map((h) => h.id)).toEqual([s.id])
  })
  it('finishing a session with no plan entry writes a locked, cooked dinner for the day it started', async () => {
    const { repos, recipe, clock } = await cooking()
    const startedAt = new Date(2026, 10, 12, 18, 30).getTime() // Thu 12 Nov, local
    clock.set(startedAt)
    const s = await repos.cook.start({ recipeId: recipe.id, startedAt })
    await repos.cook.finish(s.id, { completedAt: startedAt + 20 * 60_000 })
    const week = (await repos.plans.getWeek('2026-11-09'))!
    expect(week.entries.filter((e) => e.day === '2026-11-12')).toEqual([
      expect.objectContaining({ slot: 'dinner', recipeId: recipe.id, locked: true, status: 'cooked', cookSessionId: s.id }),
    ])
  })
  it('a second unplanned cook the same day leaves the first dinner alone; a planned same-recipe dinner is the one cooked', async () => {
    const { repos, recipe, entry, clock } = await cooking()
    const startedAt = new Date(2026, 10, 9, 18, 0).getTime() // Mon 9 Nov, the day the fixture plans
    clock.set(startedAt)
    const s = await repos.cook.start({ recipeId: recipe.id, startedAt })
    await repos.cook.finish(s.id, { completedAt: startedAt + 1000 })
    expect((await repos.plans.entries(entry.planId)).filter((e) => e.day === '2026-11-09')).toEqual([
      expect.objectContaining({ id: entry.id, status: 'cooked', cookSessionId: s.id, servings: 6 }),
    ])
    const other = await repos.recipes.create({ ...PANCAKES, title: 'Other' })
    const s2 = await repos.cook.start({ recipeId: other.id, startedAt })
    await repos.cook.finish(s2.id, { completedAt: startedAt + 2000 })
    expect((await repos.plans.entries(entry.planId)).filter((e) => e.day === '2026-11-09')).toHaveLength(1)
  })
  it('finishing cancels running timers', async () => {
    const { repos, recipe, clock } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id })
    const t = await repos.cook.startTimer({ sessionId: s.id, label: 'pasta', durationSec: 600, at: clock.get() })
    await repos.cook.finish(s.id)
    expect((await repos.cook.getTimer(t.id))?.status).toBe('cancelled')
  })
  it('abandoning ends the session without counting a cook', async () => {
    const { repos, recipe } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id })
    await repos.cook.abandon(s.id)
    expect((await repos.cook.get(s.id))?.phase).toBe('abandoned')
    expect((await repos.recipes.get(recipe.id))?.cookCount).toBe(0)
    expect(await repos.cook.active()).toBeNull()
  })
  it('can change servings mid-cook', async () => {
    const { repos, recipe } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id })
    await repos.cook.setServings(s.id, 8)
    expect((await repos.cook.get(s.id))?.servings).toBe(8)
  })
})

describe('cook timers', () => {
  const T0 = 10_000_000
  it('runs from an absolute end time', async () => {
    const { repos } = await cooking()
    const t = await repos.cook.startTimer({ label: 'rice', durationSec: 600, at: T0 })
    expect(t).toMatchObject({ status: 'running', endsAt: T0 + 600_000, durationSec: 600 })
    const [live] = await repos.cook.timers(null, T0 + 100_000)
    expect(live.remaining).toBe(500)
  })
  it('survives a "restart": remaining time comes from the clock, not a counter', async () => {
    const { repos } = await cooking()
    await repos.cook.startTimer({ label: 'rice', durationSec: 600, at: T0 })
    const [after] = await repos.cook.timers(null, T0 + 590_000)
    expect(after.remaining).toBe(10)
    const [late] = await repos.cook.timers(null, T0 + 700_000)
    expect(late.status).toBe('done')
    expect(late.remaining).toBe(0)
  })
  it('pauses and resumes without losing time', async () => {
    const { repos } = await cooking()
    const t = await repos.cook.startTimer({ label: 'rice', durationSec: 600, at: T0 })
    const p = (await repos.cook.pauseTimer(t.id, T0 + 200_000))!
    expect(p).toMatchObject({ status: 'paused', remainingSec: 400, endsAt: null })
    expect((await repos.cook.timers(null, T0 + 9_000_000))[0].remaining).toBe(400)
    const r = (await repos.cook.resumeTimer(t.id, T0 + 1_000_000))!
    expect(r).toMatchObject({ status: 'running', endsAt: T0 + 1_400_000 })
  })
  it('extends running, paused and finished timers', async () => {
    const { repos } = await cooking()
    const t = await repos.cook.startTimer({ label: 'x', durationSec: 60, at: T0 })
    expect((await repos.cook.extendTimer(t.id, 60, T0 + 10_000))?.endsAt).toBe(T0 + 120_000)
    await repos.cook.pauseTimer(t.id, T0 + 20_000)
    expect((await repos.cook.extendTimer(t.id, 30))?.remainingSec).toBe(130)
    const d = await repos.cook.startTimer({ label: 'y', durationSec: 5, at: T0 })
    await repos.cook.expireDue(T0 + 10_000)
    const back = (await repos.cook.extendTimer(d.id, 60, T0 + 11_000))!
    expect(back).toMatchObject({ status: 'running', endsAt: T0 + 71_000 })
  })
  it('expireDue marks finished timers once so the UI alerts once', async () => {
    const { repos } = await cooking()
    await repos.cook.startTimer({ label: 'a', durationSec: 5, at: T0 })
    await repos.cook.startTimer({ label: 'b', durationSec: 500, at: T0 })
    expect((await repos.cook.expireDue(T0 + 6_000)).map((t) => t.label)).toEqual(['a'])
    expect(await repos.cook.expireDue(T0 + 7_000)).toEqual([])
  })
  it('cancel and no-op cases', async () => {
    const { repos } = await cooking()
    const t = await repos.cook.startTimer({ label: 'a', durationSec: 50, at: T0 })
    await repos.cook.cancelTimer(t.id)
    expect((await repos.cook.getTimer(t.id))?.status).toBe('cancelled')
    expect(await repos.cook.timers()).toEqual([])
    expect(await repos.cook.pauseTimer('missing')).toBeNull()
    expect(await repos.cook.resumeTimer(t.id)).toMatchObject({ status: 'cancelled' })
  })
  it('lists timers per session', async () => {
    const { repos, recipe } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id })
    await repos.cook.startTimer({ sessionId: s.id, stepPosition: 2, label: 'cook', durationSec: 120, at: T0 })
    await repos.cook.startTimer({ label: 'other', durationSec: 120, at: T0 })
    expect((await repos.cook.timers(s.id, T0)).map((t) => t.label)).toEqual(['cook'])
    expect(await repos.cook.timers(null, T0)).toHaveLength(2)
  })
})

describe('finishTimerEarly and sessionTimers', () => {
  const T0 = 10_000_000
  it('a running timer becomes done with the time it really ran', async () => {
    const { repos } = await cooking()
    const t = await repos.cook.startTimer({ label: 'simmer', durationSec: 900, at: T0 })
    const d = (await repos.cook.finishTimerEarly(t.id, T0 + 300_000))!
    expect(d).toMatchObject({ status: 'done', durationSec: 300, endsAt: T0 + 300_000, remainingSec: null })
  })
  it('counts extensions and pauses: ran = duration - remaining', async () => {
    const { repos } = await cooking()
    const t = await repos.cook.startTimer({ label: 'simmer', durationSec: 600, at: T0 })
    await repos.cook.extendTimer(t.id, 60, T0 + 10_000) // 660 s, ends T0 + 660 s
    await repos.cook.pauseTimer(t.id, T0 + 100_000) // 560 s left
    await repos.cook.resumeTimer(t.id, T0 + 500_000) // ends T0 + 1_060_000
    const d = (await repos.cook.finishTimerEarly(t.id, T0 + 600_000))!
    expect(d.status).toBe('done')
    expect(d.durationSec).toBe(200) // 100 s before the pause + 100 s after
  })
  it('a paused timer becomes done with duration - remaining', async () => {
    const { repos } = await cooking()
    const t = await repos.cook.startTimer({ label: 'rice', durationSec: 600, at: T0 })
    await repos.cook.pauseTimer(t.id, T0 + 200_000)
    const d = (await repos.cook.finishTimerEarly(t.id, T0 + 900_000))!
    expect(d).toMatchObject({ status: 'done', durationSec: 200, remainingSec: null })
  })
  it('leaves a done or cancelled timer as it is, and answers null for a missing one', async () => {
    const { repos } = await cooking()
    const a = await repos.cook.startTimer({ label: 'a', durationSec: 5, at: T0 })
    await repos.cook.expireDue(T0 + 10_000)
    expect(await repos.cook.finishTimerEarly(a.id, T0 + 20_000)).toMatchObject({ status: 'done', durationSec: 5, endsAt: T0 + 5_000 })
    const b = await repos.cook.startTimer({ label: 'b', durationSec: 50, at: T0 })
    await repos.cook.cancelTimer(b.id)
    expect((await repos.cook.finishTimerEarly(b.id, T0 + 1_000))?.status).toBe('cancelled')
    expect(await repos.cook.finishTimerEarly('nope')).toBeNull()
  })
  it('sessionTimers lists every timer of the session in start order, done and cancelled included', async () => {
    const { repos, recipe } = await cooking()
    const s = await repos.cook.start({ recipeId: recipe.id })
    const other = await repos.cook.start({ recipeId: (await repos.recipes.create({ ...PANCAKES, title: 'Other' })).id })
    const a = await repos.cook.startTimer({ sessionId: s.id, label: 'a', durationSec: 60, at: T0 + 2000 })
    const b = await repos.cook.startTimer({ sessionId: s.id, label: 'b', durationSec: 60, at: T0 + 1000 })
    const c = await repos.cook.startTimer({ sessionId: s.id, label: 'c', durationSec: 60, at: T0 + 3000 })
    await repos.cook.startTimer({ sessionId: other.id, label: 'x', durationSec: 60, at: T0 })
    await repos.cook.cancelTimer(c.id)
    await repos.cook.finishTimerEarly(a.id, T0 + 5000)
    const list = await repos.cook.sessionTimers(s.id)
    expect(list.map((t) => [t.label, t.status])).toEqual([['b', 'running'], ['a', 'done'], ['c', 'cancelled']])
    expect(list.map((t) => t.id)).toEqual([b.id, a.id, c.id])
  })
})
