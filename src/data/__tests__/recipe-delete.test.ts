// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it, vi } from 'vitest'
import type { SqlValue } from '../db'
import { changedSince } from '../repo'
import { shoppingForWeek } from '../../plan'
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
  const skippedEntry = await s.repos.plans.setEntry(plan.id, { day: DAY(5), recipeId: gone.id, servings: 2 })
  await s.repos.plans.setStatus(skippedEntry.id, 'skipped')
  return { ...s, gone, kept, plan, planEntry, lockedEntry, cookedEntry, keptEntry, outEntry, skippedEntry }
}

describe('deleting a recipe', () => {
  it('removes its planned entries, locked ones too, and leaves other entries alone', async () => {
    const { repos, gone, plan, planEntry, lockedEntry, skippedEntry, keptEntry, outEntry } = await planned()
    expect(await repos.recipes.remove(gone.id)).toMatchObject({ id: gone.id })
    const ids = (await repos.plans.entries(plan.id)).map((e) => e.id)
    expect(ids).not.toContain(planEntry.id)
    expect(ids).not.toContain(lockedEntry.id)
    expect(ids).not.toContain(skippedEntry.id)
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
    const { repos, gone, kept, plan } = await planned()
    const before = (await shoppingForWeek(repos, '2026-11-09', { today: DAY(0) })).projection
    expect(before.items.some((i) => i.recipes.some((r) => r.recipeId === gone.id))).toBe(true)
    await repos.recipes.remove(gone.id)
    const left = (await repos.plans.entries(plan.id)).filter((e) => e.recipeId === gone.id)
    expect(left).toEqual([])
    const after = (await shoppingForWeek(repos, '2026-11-09', { today: DAY(0) })).projection
    expect(after.items.some((i) => i.recipes.some((r) => r.recipeId === gone.id))).toBe(false)
    expect(after.items.some((i) => i.recipes.some((r) => r.recipeId === kept.id))).toBe(true)
  })

  it('writes every cascade row with the receipt time, so they all show in changedSince', async () => {
    const { repos, db, gone, planEntry, lockedEntry, skippedEntry, cookedEntry, clock } = await planned()
    const s = await repos.cook.start({ recipeId: gone.id })
    const timer = await repos.cook.startTimer({ sessionId: s.id, label: 'Simmer', durationSec: 600 })
    const cursor = clock.get()
    const receipt = (await repos.recipes.remove(gone.id))!
    const changes = (await changedSince({ db, now: () => 0 }, cursor)) as Record<string, Array<{ id: string; deleted: number; updated_at: number; status?: string; phase?: string; recipe_id?: string | null }>>
    const row = (t: string, id: string) => changes[t]?.find((r) => r.id === id)
    expect(row('recipe', gone.id)).toMatchObject({ deleted: 1, updated_at: receipt.at })
    for (const id of [planEntry.id, lockedEntry.id, skippedEntry.id]) expect(row('meal_plan_entry', id)).toMatchObject({ deleted: 1, updated_at: receipt.at })
    expect(row('meal_plan_entry', cookedEntry.id)).toMatchObject({ deleted: 0, recipe_id: null, updated_at: receipt.at })
    expect(row('cook_session', s.id)).toMatchObject({ phase: 'abandoned', updated_at: receipt.at })
    expect(row('cook_timer', timer.id)).toMatchObject({ status: 'cancelled', updated_at: receipt.at })
    expect(row('recipe_ingredient', receipt.children.recipe_ingredient[0])).toMatchObject({ deleted: 1 })
  })
})

describe('sweepOrphans', () => {
  /** What the old delete did: the recipe is soft-deleted and nothing else is touched. */
  async function legacy() {
    const s = await planned()
    await s.db.run('UPDATE recipe SET deleted=1 WHERE id=?', [s.gone.id])
    return s
  }

  it('removes planned, locked and skipped orphans, and keeps entries whose recipe exists', async () => {
    const { repos, plan, planEntry, lockedEntry, skippedEntry, cookedEntry, keptEntry, outEntry } = await legacy()
    const r = await repos.recipes.sweepOrphans()
    expect(r).toEqual({ entries: 3, detached: 1, sessions: 0 })
    const ids = (await repos.plans.entries(plan.id)).map((e) => e.id)
    expect(ids).not.toContain(planEntry.id)
    expect(ids).not.toContain(lockedEntry.id)
    expect(ids).not.toContain(skippedEntry.id)
    expect(ids).toEqual(expect.arrayContaining([cookedEntry.id, keptEntry.id, outEntry.id]))
  })

  it('recovers the title of a cooked orphan that has none, from the soft-deleted recipe row', async () => {
    // Cook creates cooked entries with a recipe id and no title; the old delete left them exactly so
    const { repos, plan, cookedEntry } = await legacy()
    await repos.recipes.sweepOrphans()
    const e = (await repos.plans.entries(plan.id)).find((x) => x.id === cookedEntry.id)
    expect(e).toMatchObject({ recipeId: null, title: 'Link test', status: 'cooked' })
  })

  it('removes a cooked orphan only when its recipe row is missing altogether', async () => {
    const { repos, db, plan, cookedEntry } = await legacy()
    await db.run('PRAGMA foreign_keys=OFF')
    await db.run('DELETE FROM recipe_ingredient WHERE recipe_id IN (SELECT recipe_id FROM meal_plan_entry WHERE id=?)', [cookedEntry.id])
    await db.run('DELETE FROM recipe_step WHERE recipe_id IN (SELECT recipe_id FROM meal_plan_entry WHERE id=?)', [cookedEntry.id])
    await db.run('DELETE FROM recipe_tag WHERE recipe_id IN (SELECT recipe_id FROM meal_plan_entry WHERE id=?)', [cookedEntry.id])
    await db.run("DELETE FROM recipe WHERE title='Link test'")
    await repos.recipes.sweepOrphans()
    expect((await repos.plans.entries(plan.id)).map((e) => e.id)).not.toContain(cookedEntry.id)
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

  it('cancels the timers of the sessions it abandons', async () => {
    const { repos, db, gone } = await planned()
    const s = await repos.cook.start({ recipeId: gone.id })
    const running = await repos.cook.startTimer({ sessionId: s.id, label: 'Simmer', durationSec: 600 })
    await db.run('UPDATE recipe SET deleted=1 WHERE id=?', [gone.id])
    await repos.recipes.sweepOrphans()
    expect((await db.get<{ status: string }>('SELECT status FROM cook_timer WHERE id=?', [running.id]))?.status).toBe('cancelled')
    expect(await repos.cook.timers(s.id)).toEqual([])
  })

  it('is one transaction: a failure part way leaves every orphan as it was', async () => {
    const { repos, db, plan, planEntry, cookedEntry } = await legacy()
    const run = db.run.bind(db)
    const spy = vi.spyOn(db, 'run').mockImplementation(async (sql: string, params?: SqlValue[]) => {
      if (sql.includes('UPDATE cook_session SET phase')) throw new Error('boom')
      return run(sql, params)
    })
    await expect(repos.recipes.sweepOrphans()).rejects.toThrow('boom')
    spy.mockRestore()
    const entries = await repos.plans.entries(plan.id)
    expect(entries.map((e) => e.id)).toContain(planEntry.id) // the delete was rolled back
    expect(entries.find((e) => e.id === cookedEntry.id)).toMatchObject({ title: null }) // and so was the title copy
    expect(await repos.recipes.sweepOrphans()).toMatchObject({ entries: 3, detached: 1 }) // a retry finishes the job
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

describe('Undo: restore(receipt)', () => {
  const TABLES = ['recipe', 'recipe_ingredient', 'recipe_step', 'recipe_tag', 'recipe_note', 'meal_plan_entry', 'cook_session', 'cook_session_step', 'cook_timer'] as const
  /** Every row of the tables the delete touches, without the sync clock. */
  async function snapshot(db: Awaited<ReturnType<typeof planned>>['db']) {
    const out: Record<string, unknown[]> = {}
    for (const t of TABLES) out[t] = (await db.all(`SELECT * FROM ${t} ORDER BY id`)).map(({ updated_at: _u, ...r }) => r)
    return out
  }

  it('gives the same rows back after remove (same id, cook stats, entries, session, timers)', async () => {
    const { repos, db, gone, plan } = await planned()
    await repos.recipes.setFavorite(gone.id, true)
    await repos.recipes.addNote(gone.id, 'less salt')
    await repos.recipes.recordCooked(gone.id, 1_700_000_500_000, { rating: 4, wouldCookAgain: true })
    const s = await repos.cook.start({ recipeId: gone.id })
    await repos.cook.startTimer({ sessionId: s.id, label: 'Simmer', durationSec: 600 })
    const before = await snapshot(db)
    const receipt = (await repos.recipes.remove(gone.id))!
    expect(await repos.recipes.get(gone.id)).toBeNull()
    expect(await repos.recipes.restore(receipt)).toBe(true)
    expect(await snapshot(db)).toEqual(before)
    const back = (await repos.recipes.get(gone.id))!
    expect(back).toMatchObject({ id: gone.id, favorite: true, cookCount: 1, rating: 4 })
    expect(back.ingredients).toHaveLength(7)
    expect((await repos.plans.entries(plan.id)).filter((e) => e.recipeId === gone.id)).toHaveLength(4) // planned, locked, cooked, skipped
    expect((await repos.cook.active())?.id).toBe(s.id)
    expect(await repos.cook.timers(s.id)).toHaveLength(1)
  })

  it('brings back an imported recipe under the same id (the recipe input cannot carry it)', async () => {
    const { repos } = await setup()
    const r = await repos.recipes.create({ ...PANCAKES, source: 'paprika', externalId: 'abc' })
    const receipt = (await repos.recipes.remove(r.id))!
    await repos.recipes.restore(receipt)
    expect((await repos.recipes.get(r.id))?.id).toBe('rc:paprika:abc')
  })

  it('leaves a slot that was filled again in the meantime alone', async () => {
    const { repos, gone, kept, plan, planEntry } = await planned()
    const receipt = (await repos.recipes.remove(gone.id))!
    const refilled = await repos.plans.setEntry(plan.id, { day: DAY(0), recipeId: kept.id, servings: 2 }) // same slot, same entry id
    expect(refilled.id).toBe(planEntry.id)
    await repos.recipes.restore(receipt)
    expect((await repos.plans.entries(plan.id)).find((e) => e.id === planEntry.id)).toMatchObject({ recipeId: kept.id })
  })

  it('re-attaches cooked history and takes back the title the delete copied onto it', async () => {
    const { repos, gone, plan, cookedEntry } = await planned()
    const receipt = (await repos.recipes.remove(gone.id))!
    expect((await repos.plans.entries(plan.id)).find((e) => e.id === cookedEntry.id)).toMatchObject({ recipeId: null, title: 'Link test' })
    await repos.recipes.restore(receipt)
    expect((await repos.plans.entries(plan.id)).find((e) => e.id === cookedEntry.id)).toMatchObject({ recipeId: gone.id, title: null, status: 'cooked' })
  })

  it('restores an open session to its phase, and a timer only while it has not run out', async () => {
    const { repos, db, gone, clock } = await planned()
    const s = await repos.cook.start({ recipeId: gone.id })
    await repos.cook.beginCooking(s.id)
    const phase = (await repos.cook.get(s.id))!.phase
    const longer = await repos.cook.startTimer({ sessionId: s.id, label: 'Roast', durationSec: 3600 })
    const shorter = await repos.cook.startTimer({ sessionId: s.id, label: 'Boil', durationSec: 60 })
    const receipt = (await repos.recipes.remove(gone.id))!
    expect(receipt.sessions).toEqual([{ id: s.id, phase }])
    clock.set(clock.get() + 120_000) // the 1 minute timer is over, the hour is not
    await repos.recipes.restore(receipt)
    expect((await repos.cook.get(s.id))?.phase).toBe(phase)
    const status = async (id: string) => (await db.get<{ status: string }>('SELECT status FROM cook_timer WHERE id=?', [id]))?.status
    expect(await status(longer.id)).toBe('running')
    expect(await status(shorter.id)).toBe('cancelled')
  })

  it('does nothing when the recipe is not deleted any more', async () => {
    const { repos, gone } = await planned()
    const receipt = (await repos.recipes.remove(gone.id))!
    expect(await repos.recipes.restore(receipt)).toBe(true)
    expect(await repos.recipes.restore(receipt)).toBe(false)
  })

  it('is one transaction: a failure part way leaves the recipe deleted', async () => {
    const { repos, db, gone } = await planned()
    const receipt = (await repos.recipes.remove(gone.id))!
    const run = db.run.bind(db)
    const spy = vi.spyOn(db, 'run').mockImplementation(async (sql: string, params?: SqlValue[]) => {
      if (sql.includes('UPDATE meal_plan_entry SET recipe_id=?')) throw new Error('boom')
      return run(sql, params)
    })
    await expect(repos.recipes.restore(receipt)).rejects.toThrow('boom')
    spy.mockRestore()
    expect(await repos.recipes.get(gone.id)).toBeNull()
  })

  it('does not bring back a row it did not remove (a slot refilled and cleared since)', async () => {
    const { repos, db, gone, kept, plan, planEntry } = await planned()
    const receipt = (await repos.recipes.remove(gone.id))!
    await repos.plans.setEntry(plan.id, { day: DAY(0), recipeId: kept.id, servings: 3 }) // same slot, same id, revives the row
    await repos.plans.clearEntry(plan.id, DAY(0))
    await repos.recipes.restore(receipt)
    const row = await db.get<{ deleted: number }>('SELECT deleted FROM meal_plan_entry WHERE id=?', [planEntry.id])
    expect(row?.deleted).toBe(1)
  })

  it('puts a cooked entry nothing could name back too (no title, recipe title blank)', async () => {
    const { repos, db, gone, cookedEntry, clock } = await planned()
    await db.run("UPDATE recipe SET title='  ' WHERE id=?", [gone.id])
    await db.run('UPDATE meal_plan_entry SET title=NULL WHERE id=?', [cookedEntry.id])
    clock.set(clock.get() + 10)
    const receipt = (await repos.recipes.remove(gone.id))!
    expect(receipt.entryIds).toContain(cookedEntry.id)
    expect(receipt.detachedEntryIds).not.toContain(cookedEntry.id)
    await repos.recipes.restore(receipt)
    const row = await db.get<{ deleted: number; recipe_id: string }>('SELECT deleted, recipe_id FROM meal_plan_entry WHERE id=?', [cookedEntry.id])
    expect(row).toMatchObject({ deleted: 0, recipe_id: gone.id })
  })

  it('ignores a stale receipt once the recipe was deleted again', async () => {
    const { repos, gone, clock } = await planned()
    const first = (await repos.recipes.remove(gone.id))!
    clock.set(clock.get() + 1000)
    expect(await repos.recipes.restore(first)).toBe(true)
    clock.set(clock.get() + 1000)
    const second = (await repos.recipes.remove(gone.id))!
    clock.set(clock.get() + 1000)
    expect(await repos.recipes.restore(first)).toBe(false)
    expect(await repos.recipes.get(gone.id)).toBeNull()
    expect(await repos.recipes.restore(second)).toBe(true)
    expect(await repos.recipes.get(gone.id)).not.toBeNull()
  })
})
