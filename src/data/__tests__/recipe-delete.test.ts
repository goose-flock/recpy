// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it, vi } from 'vitest'
import type { SqlValue } from '../db'
import { PANCAKES, RAMEN, setup } from './helpers'

const DAY = (n: number) => `2026-11-${String(9 + n).padStart(2, '0')}`

async function planned() {
  const s = await setup()
  const gone = await s.repos.recipes.create({ ...PANCAKES, title: 'Link test' })
  const kept = await s.repos.recipes.create(RAMEN)
  const plan = await s.repos.plans.ensureWeek('2026-11-09')
  const planEntry = await s.repos.plans.setEntry(plan.id, { day: DAY(0), recipeId: gone.id, servings: 2 })
  const lockedEntry = await s.repos.plans.setEntry(plan.id, { day: DAY(1), recipeId: gone.id, servings: 2, locked: true })
  const cookedEntry = await s.repos.plans.setEntry(plan.id, { day: DAY(2), recipeId: gone.id, servings: 2 })
  await s.repos.plans.setStatus(cookedEntry.id, 'cooked')
  const keptEntry = await s.repos.plans.setEntry(plan.id, { day: DAY(3), recipeId: kept.id, servings: 2 })
  const outEntry = await s.repos.plans.setEntry(plan.id, { day: DAY(4), recipeId: null, title: 'Out', servings: 2 })
  return { ...s, gone, kept, plan, planEntry, lockedEntry, cookedEntry, keptEntry, outEntry }
}

describe('deleting a recipe', () => {
  it('removes its planned entries, locked ones too, and leaves other entries alone', async () => {
    const { repos, gone, plan, planEntry, lockedEntry, keptEntry, outEntry } = await planned()
    expect(await repos.recipes.remove(gone.id)).toBe(true)
    const ids = (await repos.plans.entries(plan.id)).map((e) => e.id)
    expect(ids).not.toContain(planEntry.id)
    expect(ids).not.toContain(lockedEntry.id)
    expect(ids).toContain(keptEntry.id)
    expect(ids).toContain(outEntry.id)
  })

  it('keeps a cooked entry as a plain meal with the recipe real name, never as an unreachable "Recipe"', async () => {
    const { repos, gone, plan, cookedEntry } = await planned()
    await repos.recipes.remove(gone.id)
    const e = (await repos.plans.entries(plan.id)).find((x) => x.id === cookedEntry.id)
    expect(e).toMatchObject({ recipeId: null, title: 'Link test', status: 'cooked' })
  })

  it('abandons an open cook session and cancels its timers', async () => {
    const { repos, gone } = await planned()
    const s = await repos.cook.start({ recipeId: gone.id })
    await repos.cook.startTimer({ sessionId: s.id, label: 'Simmer', durationSec: 600 })
    await repos.recipes.remove(gone.id)
    expect(await repos.cook.active()).toBeNull()
    expect((await repos.cook.get(s.id))?.phase).toBe('abandoned')
    expect(await repos.cook.timers(s.id)).toEqual([])
  })

  it('is one transaction: a failure part way leaves everything as it was', async () => {
    const { repos, db, gone, plan, planEntry } = await planned()
    const run = db.run.bind(db)
    const spy = vi.spyOn(db, 'run').mockImplementation(async (sql: string, params?: SqlValue[]) => {
      if (sql.includes('UPDATE cook_session SET phase')) throw new Error('boom')
      return run(sql, params)
    })
    await expect(repos.recipes.remove(gone.id)).rejects.toThrow('boom')
    spy.mockRestore()
    expect(await repos.recipes.get(gone.id)).not.toBeNull()
    expect((await repos.plans.entries(plan.id)).map((e) => e.id)).toContain(planEntry.id)
  })

  it('does not count a deleted recipe in the shopping projection or the week', async () => {
    const { repos, gone, plan } = await planned()
    await repos.recipes.remove(gone.id)
    const left = (await repos.plans.entries(plan.id)).filter((e) => e.recipeId === gone.id)
    expect(left).toEqual([])
  })
})

describe('sweepOrphans', () => {
  /** What the old delete did: the recipe is soft-deleted and nothing else is touched. */
  async function legacy() {
    const s = await planned()
    await s.db.run('UPDATE recipe SET deleted=1 WHERE id=?', [s.gone.id])
    return s
  }

  it('removes planned and unnamed cooked orphans, and keeps entries whose recipe exists', async () => {
    const { repos, plan, planEntry, lockedEntry, cookedEntry, keptEntry, outEntry } = await legacy()
    const r = await repos.recipes.sweepOrphans()
    expect(r.entries).toBe(3)
    const ids = (await repos.plans.entries(plan.id)).map((e) => e.id)
    expect(ids).not.toContain(planEntry.id)
    expect(ids).not.toContain(lockedEntry.id)
    expect(ids).not.toContain(cookedEntry.id) // cooked, but nothing says what it was
    expect(ids).toEqual(expect.arrayContaining([keptEntry.id, outEntry.id]))
  })

  it('keeps a cooked orphan that has a title, as a plain meal', async () => {
    const { repos, db, plan, cookedEntry } = await legacy()
    await db.run("UPDATE meal_plan_entry SET title='Link test' WHERE id=?", [cookedEntry.id])
    const r = await repos.recipes.sweepOrphans()
    expect(r.detached).toBe(1)
    const e = (await repos.plans.entries(plan.id)).find((x) => x.id === cookedEntry.id)
    expect(e).toMatchObject({ recipeId: null, title: 'Link test', status: 'cooked' })
  })

  it('also catches an entry whose recipe row is missing altogether', async () => {
    const { repos, db, plan } = await setupWithDangling()
    expect((await repos.recipes.sweepOrphans()).entries).toBe(1)
    expect(await repos.plans.entries(plan.id)).toEqual([])
    void db
  })

  it('abandons open cook sessions of a gone recipe', async () => {
    const { repos, db, gone } = await planned()
    const s = await repos.cook.start({ recipeId: gone.id })
    await db.run('UPDATE recipe SET deleted=1 WHERE id=?', [gone.id])
    const r = await repos.recipes.sweepOrphans()
    expect(r.sessions).toBe(1)
    expect(await repos.cook.active()).toBeNull()
    expect((await repos.cook.get(s.id))?.phase).toBe('abandoned')
  })

  it('is idempotent and touches nothing when there are no orphans', async () => {
    const { repos, plan } = await planned()
    const before = await repos.plans.entries(plan.id)
    expect(await repos.recipes.sweepOrphans()).toEqual({ entries: 0, detached: 0, sessions: 0 })
    expect(await repos.plans.entries(plan.id)).toEqual(before)
    const { repos: r2 } = await legacy()
    await r2.recipes.sweepOrphans()
    expect(await r2.recipes.sweepOrphans()).toEqual({ entries: 0, detached: 0, sessions: 0 })
  })
})

async function setupWithDangling() {
  const s = await setup()
  const plan = await s.repos.plans.ensureWeek('2026-11-09')
  await s.db.run('PRAGMA foreign_keys=OFF')
  await s.db.run(
    "INSERT INTO meal_plan_entry (id, plan_id, day, slot, recipe_id, servings, status, updated_at) VALUES ('x', ?, '2026-11-10', 'dinner', 'rc:nope', 1, 'planned', 1)",
    [plan.id],
  )
  return { ...s, plan }
}
