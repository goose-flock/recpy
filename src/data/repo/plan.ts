// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, bool, fromJson, makeCtx, nn, softDelete, toJson, upsert } from './base'
import type { EntryStatus, MealPlan, MealSlot, PlanEntry } from '../types'

export interface EntryInput {
  day: string
  slot?: MealSlot
  recipeId?: string | null
  title?: string | null
  servings: number
  locked?: boolean
  reasons?: string[]
}

const entryOf = (r: Record<string, unknown>): PlanEntry => ({
  id: r.id as string,
  planId: r.plan_id as string,
  day: r.day as string,
  slot: r.slot as MealSlot,
  recipeId: nn(r.recipe_id as string | null) ?? null,
  title: nn(r.title as string | null) ?? null,
  servings: r.servings as number,
  locked: bool(r.locked),
  status: r.status as EntryStatus,
  reasons: fromJson(r.reasons, [] as string[]),
  cookSessionId: nn(r.cook_session_id as string | null) ?? null,
})

export function createPlanRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function entries(planId: string): Promise<PlanEntry[]> {
    const rows = await db.all(
      `SELECT * FROM meal_plan_entry WHERE plan_id=? AND deleted=0
       ORDER BY day, CASE slot WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'dinner' THEN 2 ELSE 3 END`,
      [planId],
    )
    return rows.map(entryOf)
  }

  async function ensureWeek(weekStart: string, defaultServings = 2): Promise<MealPlan> {
    const cur = await db.get('SELECT * FROM meal_plan WHERE week_start=? AND deleted=0', [weekStart])
    let id: string
    if (cur) id = cur.id as string
    else {
      id = `mp:${weekStart}` // deterministic: two devices creating the same week converge on one row
      await upsert(ctx, 'meal_plan', { id, week_start: weekStart, name: null, default_servings: defaultServings })
    }
    return (await getWeek(weekStart))!
  }

  async function getWeek(weekStart: string): Promise<MealPlan | null> {
    const p = await db.get('SELECT * FROM meal_plan WHERE week_start=? AND deleted=0', [weekStart])
    if (!p) return null
    return {
      id: p.id as string, weekStart: p.week_start as string, name: nn(p.name as string | null) ?? null,
      defaultServings: p.default_servings as number, entries: await entries(p.id as string),
    }
  }

  return {
    ensureWeek,
    getWeek,
    entries,

    /** One meal per (plan, day, slot): setting it again replaces it. */
    async setEntry(planId: string, input: EntryInput): Promise<PlanEntry> {
      const slot = input.slot ?? 'dinner'
      const id = `${planId}:${input.day}:${slot}`
      await upsert(ctx, 'meal_plan_entry', {
        id, plan_id: planId, day: input.day, slot, recipe_id: input.recipeId ?? null, title: input.title ?? null,
        servings: input.servings, locked: input.locked ? 1 : 0, status: 'planned', reasons: toJson(input.reasons ?? []), cook_session_id: null,
      })
      const r = await db.get('SELECT * FROM meal_plan_entry WHERE id=?', [id])
      return entryOf(r!)
    },

    async clearEntry(planId: string, day: string, slot: MealSlot = 'dinner'): Promise<boolean> {
      return (await softDelete(ctx, 'meal_plan_entry', 'id=?', [`${planId}:${day}:${slot}`])) > 0
    },

    async setLocked(entryId: string, locked: boolean): Promise<void> {
      await db.run('UPDATE meal_plan_entry SET locked=?, updated_at=? WHERE id=? AND deleted=0', [locked ? 1 : 0, ctx.now(), entryId])
    },

    async setServings(entryId: string, servings: number): Promise<void> {
      await db.run('UPDATE meal_plan_entry SET servings=?, updated_at=? WHERE id=? AND deleted=0', [servings, ctx.now(), entryId])
    },

    async setStatus(entryId: string, status: EntryStatus, cookSessionId?: string | null): Promise<void> {
      await db.run(
        'UPDATE meal_plan_entry SET status=?, cook_session_id=coalesce(?, cook_session_id), updated_at=? WHERE id=? AND deleted=0',
        [status, cookSessionId ?? null, ctx.now(), entryId],
      )
    },

    /** Move a meal to another day/slot, swapping if the target is taken. */
    async move(entryId: string, day: string, slot: MealSlot = 'dinner'): Promise<void> {
      await ctx.db.transaction(async () => {
        const from = await db.get('SELECT * FROM meal_plan_entry WHERE id=? AND deleted=0', [entryId])
        if (!from) return
        const planId = from.plan_id as string
        const targetId = `${planId}:${day}:${slot}`
        if (targetId === entryId) return
        const target = await db.get('SELECT * FROM meal_plan_entry WHERE id=? AND deleted=0', [targetId])
        const a = entryOf(from)
        await softDelete(ctx, 'meal_plan_entry', 'id=?', [entryId])
        if (target) {
          const b = entryOf(target)
          await upsert(ctx, 'meal_plan_entry', { id: entryId, plan_id: planId, day: a.day, slot: a.slot, recipe_id: b.recipeId, title: b.title, servings: b.servings, locked: b.locked ? 1 : 0, status: b.status, reasons: toJson(b.reasons), cook_session_id: b.cookSessionId })
        }
        await upsert(ctx, 'meal_plan_entry', { id: targetId, plan_id: planId, day, slot, recipe_id: a.recipeId, title: a.title, servings: a.servings, locked: a.locked ? 1 : 0, status: a.status, reasons: toJson(a.reasons), cook_session_id: a.cookSessionId })
      })
    },

    /** Replace every unlocked, uncooked entry of a plan with `next`; locked and cooked ones stay. */
    async replaceUnlocked(planId: string, next: EntryInput[]): Promise<PlanEntry[]> {
      await ctx.db.transaction(async () => {
        await softDelete(ctx, 'meal_plan_entry', "plan_id=? AND locked=0 AND status='planned'", [planId])
        for (const e of next) {
          const slot = e.slot ?? 'dinner'
          const id = `${planId}:${e.day}:${slot}`
          const taken = await db.get('SELECT id FROM meal_plan_entry WHERE id=? AND deleted=0', [id])
          if (taken) continue // locked or cooked entry keeps the slot
          await upsert(ctx, 'meal_plan_entry', {
            id, plan_id: planId, day: e.day, slot, recipe_id: e.recipeId ?? null, title: e.title ?? null, servings: e.servings,
            locked: e.locked ? 1 : 0, status: 'planned', reasons: toJson(e.reasons ?? []), cook_session_id: null,
          })
        }
      })
      return entries(planId)
    },

    /** The plan id an entry belongs to (entry ids are planId:day:slot). */
    async getWeekByEntry(entryId: string): Promise<string | null> {
      const r = await db.get<{ plan_id: string }>('SELECT plan_id FROM meal_plan_entry WHERE id=?', [entryId])
      return r?.plan_id ?? null
    },

    /** Entries across all plans that used a recipe in the last `sinceDay`..today window, for the variety penalty. */
    async recentRecipeIds(sinceDay: string): Promise<string[]> {
      const rows = await db.all(
        `SELECT recipe_id FROM meal_plan_entry WHERE deleted=0 AND recipe_id IS NOT NULL AND day >= ? ORDER BY day DESC`,
        [sinceDay],
      )
      return [...new Set(rows.map((r) => r.recipe_id as string))]
    },
  }
}
export type PlanRepo = ReturnType<typeof createPlanRepo>
