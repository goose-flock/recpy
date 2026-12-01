// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, bool, fromJson, makeCtx, newId, nn, toJson, upsert } from './base'
import { createPlanRepo } from './plan'
import { createRecipeRepo } from './recipe'
import { createProfileRepo } from './profile'
import { isoDay, weekStartOf } from '../../plan/dates'
import { effectiveStatus, remainingSec } from '../../cook/timers'
import type { CookPhase, CookSession, CookTimer, TimerStatus } from '../types'

export interface StartInput {
  recipeId: string
  entryId?: string | null
  /** Defaults to the plan entry's servings, else the recipe's own. */
  servings?: number
  startedAt?: number
}

export interface FinishInput {
  rating?: number | null
  wouldCookAgain?: boolean | null
  notes?: string | null
  substitutions?: Array<{ original: string; replacement: string }>
  skipped?: Array<{ what: string; reason?: string }>
  completedAt?: number
}

const timerOf = (r: Record<string, unknown>): CookTimer => ({
  id: r.id as string,
  sessionId: nn(r.session_id as string | null) ?? null,
  stepPosition: nn(r.step_position as number | null) ?? null,
  label: r.label as string,
  durationSec: r.duration_sec as number,
  status: r.status as TimerStatus,
  startedAt: r.started_at as number,
  endsAt: nn(r.ends_at as number | null) ?? null,
  remainingSec: nn(r.remaining_sec as number | null) ?? null,
})

export function createCookRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)
  const recipes = createRecipeRepo(db, opts)
  const plans = createPlanRepo(db, opts)
  const profile = createProfileRepo(db, opts)

  async function get(id: string): Promise<CookSession | null> {
    const r = await db.get('SELECT * FROM cook_session WHERE id=? AND deleted=0', [id])
    if (!r) return null
    const steps = await db.all('SELECT * FROM cook_session_step WHERE session_id=? AND deleted=0 ORDER BY position', [id])
    return {
      id, recipeId: r.recipe_id as string, entryId: nn(r.entry_id as string | null) ?? null, startedAt: r.started_at as number,
      completedAt: nn(r.completed_at as number | null) ?? null, servings: r.servings as number, phase: r.phase as CookPhase,
      currentStep: r.current_step as number, rating: nn(r.rating as number | null) ?? null,
      wouldCookAgain: r.would_cook_again == null ? null : bool(r.would_cook_again),
      substitutions: fromJson(r.substitutions, []), skipped: fromJson(r.skipped, []), notes: nn(r.notes as string | null) ?? null,
      steps: steps.map((s) => ({ position: s.position as number, doneAt: nn(s.done_at as number | null) ?? null, skipped: bool(s.skipped) })),
    }
  }

  async function patch(id: string, cols: Record<string, string | number | null>): Promise<void> {
    const keys = Object.keys(cols)
    await db.run(`UPDATE cook_session SET ${keys.map((k) => `${k}=?`).join(',')}, updated_at=? WHERE id=? AND deleted=0`, [...keys.map((k) => cols[k]), ctx.now(), id])
  }

  /**
   * A dinner cooked from Tonight or a Recipe has no plan entry. Week must still show it, so the day it was started gets a
   * locked, cooked entry unless the day already holds a dinner; if that dinner is the same recipe it is
   * the one just cooked and is marked so.
   */
  async function recordUnplannedDinner(s: CookSession, sessionId: string): Promise<void> {
    const settings = await profile.getSettings()
    const day = isoDay(new Date(s.startedAt))
    const plan = await plans.ensureWeek(weekStartOf(day, settings.weekStartsOn), settings.defaultServings)
    const there = plan.entries.find((e) => e.day === day && e.slot === 'dinner')
    if (there) {
      if (there.recipeId === s.recipeId && there.status !== 'cooked') await plans.setStatus(there.id, 'cooked', sessionId)
      return
    }
    const entry = await plans.setEntry(plan.id, { day, slot: 'dinner', recipeId: s.recipeId, servings: s.servings, locked: true })
    await plans.setStatus(entry.id, 'cooked', sessionId)
  }

  return {
    get,

    /** Start cooking. One unfinished session per recipe: starting again resumes it. */
    async start(input: StartInput): Promise<CookSession> {
      const open = await db.get<{ id: string }>(
        "SELECT id FROM cook_session WHERE recipe_id=? AND deleted=0 AND phase IN ('prep','cooking') ORDER BY started_at DESC LIMIT 1",
        [input.recipeId],
      )
      if (open) return (await get(open.id))!
      const recipe = await recipes.get(input.recipeId)
      if (!recipe) throw new Error(`recipe ${input.recipeId} not found`)
      let servings = input.servings
      if (servings === undefined && input.entryId) {
        const e = await db.get<{ servings: number }>('SELECT servings FROM meal_plan_entry WHERE id=? AND deleted=0', [input.entryId])
        servings = e?.servings
      }
      const id = newId('ck')
      await ctx.db.transaction(async () => {
        await upsert(ctx, 'cook_session', {
          id, recipe_id: input.recipeId, entry_id: input.entryId ?? null, started_at: input.startedAt ?? ctx.now(),
          servings: servings ?? recipe.servings, phase: 'prep', current_step: 0,
        })
        for (const s of recipe.steps) await upsert(ctx, 'cook_session_step', { id: `${id}:${s.position}`, session_id: id, position: s.position, skipped: 0 })
      })
      return (await get(id))!
    },

    /** Prep is done: move to the first step. */
    async beginCooking(id: string): Promise<CookSession | null> {
      await patch(id, { phase: 'cooking', current_step: 0 })
      return get(id)
    },

    async setServings(id: string, servings: number): Promise<void> {
      await patch(id, { servings })
    },

    /** Mark the current step done and move to the next. Returns the session; `phase` stays 'cooking' on the last step so finishing is explicit. */
    async nextStep(id: string): Promise<CookSession | null> {
      const s = await get(id)
      if (!s || s.phase === 'finished' || s.phase === 'abandoned') return s
      const cur = s.currentStep
      await db.run('UPDATE cook_session_step SET done_at=coalesce(done_at, ?), updated_at=? WHERE id=?', [ctx.now(), ctx.now(), `${id}:${cur}`])
      const next = Math.min(cur + 1, Math.max(0, s.steps.length - 1))
      await patch(id, { phase: 'cooking', current_step: next })
      return get(id)
    },

    async skipStep(id: string): Promise<CookSession | null> {
      const s = await get(id)
      if (!s) return null
      await db.run('UPDATE cook_session_step SET skipped=1, updated_at=? WHERE id=?', [ctx.now(), `${id}:${s.currentStep}`])
      const next = Math.min(s.currentStep + 1, Math.max(0, s.steps.length - 1))
      await patch(id, { phase: 'cooking', current_step: next })
      return get(id)
    },

    async previousStep(id: string): Promise<CookSession | null> {
      const s = await get(id)
      if (!s) return null
      await patch(id, { current_step: Math.max(0, s.currentStep - 1) })
      return get(id)
    },

    async goToStep(id: string, position: number): Promise<CookSession | null> {
      const s = await get(id)
      if (!s) return null
      await patch(id, { phase: 'cooking', current_step: Math.min(Math.max(0, position), Math.max(0, s.steps.length - 1)) })
      return get(id)
    },

    async addSubstitution(id: string, original: string, replacement: string): Promise<void> {
      const s = await get(id)
      if (!s) return
      await patch(id, { substitutions: toJson([...s.substitutions, { original, replacement }]) })
    },

    async finish(id: string, input: FinishInput = {}): Promise<CookSession | null> {
      const s = await get(id)
      if (!s) return null
      const at = input.completedAt ?? ctx.now()
      await ctx.db.transaction(async () => {
        await patch(id, {
          phase: 'finished', completed_at: at, rating: input.rating ?? null,
          would_cook_again: input.wouldCookAgain == null ? null : input.wouldCookAgain ? 1 : 0, notes: input.notes ?? null,
          substitutions: toJson(input.substitutions ?? s.substitutions), skipped: toJson(input.skipped ?? s.skipped),
        })
        await recipes.recordCooked(s.recipeId, at, { rating: input.rating, wouldCookAgain: input.wouldCookAgain })
        if (s.entryId) await plans.setStatus(s.entryId, 'cooked', id)
        else await recordUnplannedDinner(s, id)
        await db.run("UPDATE cook_timer SET status='cancelled', updated_at=? WHERE session_id=? AND deleted=0 AND status IN ('running','paused')", [ctx.now(), id])
      })
      return get(id)
    },

    async abandon(id: string): Promise<void> {
      await ctx.db.transaction(async () => {
        await patch(id, { phase: 'abandoned', completed_at: ctx.now() })
        await db.run("UPDATE cook_timer SET status='cancelled', updated_at=? WHERE session_id=? AND deleted=0 AND status IN ('running','paused')", [ctx.now(), id])
      })
    },

    /** The unfinished session, if any: the "resume cooking" banner. */
    async active(): Promise<CookSession | null> {
      const r = await db.get<{ id: string }>("SELECT id FROM cook_session WHERE deleted=0 AND phase IN ('prep','cooking') ORDER BY started_at DESC LIMIT 1")
      return r ? get(r.id) : null
    },

    async history(recipeId: string, limit = 20): Promise<CookSession[]> {
      const rows = await db.all("SELECT id FROM cook_session WHERE recipe_id=? AND deleted=0 AND phase='finished' ORDER BY started_at DESC LIMIT ?", [recipeId, limit])
      const out: CookSession[] = []
      for (const r of rows) out.push((await get(r.id as string))!)
      return out
    },

    // ── timers ────────────────────────────────────────────────────────────
    async startTimer(input: { sessionId?: string | null; stepPosition?: number | null; label: string; durationSec: number; at?: number }): Promise<CookTimer> {
      const id = newId('tm')
      const at = input.at ?? ctx.now()
      await upsert(ctx, 'cook_timer', {
        id, session_id: input.sessionId ?? null, step_position: input.stepPosition ?? null, label: input.label,
        duration_sec: input.durationSec, status: 'running', started_at: at, ends_at: at + input.durationSec * 1000, remaining_sec: null,
      })
      return (await this.getTimer(id))!
    },

    async getTimer(id: string): Promise<CookTimer | null> {
      const r = await db.get('SELECT * FROM cook_timer WHERE id=? AND deleted=0', [id])
      return r ? timerOf(r) : null
    },

    async pauseTimer(id: string, at = ctx.now()): Promise<CookTimer | null> {
      const t = await this.getTimer(id)
      if (!t || effectiveStatus(t, at) !== 'running') return t
      await db.run("UPDATE cook_timer SET status='paused', remaining_sec=?, ends_at=NULL, updated_at=? WHERE id=?", [remainingSec(t, at), ctx.now(), id])
      return this.getTimer(id)
    },

    async resumeTimer(id: string, at = ctx.now()): Promise<CookTimer | null> {
      const t = await this.getTimer(id)
      if (!t || t.status !== 'paused') return t
      await db.run("UPDATE cook_timer SET status='running', ends_at=?, remaining_sec=NULL, updated_at=? WHERE id=?", [at + (t.remainingSec ?? t.durationSec) * 1000, ctx.now(), id])
      return this.getTimer(id)
    },

    async cancelTimer(id: string): Promise<void> {
      await db.run("UPDATE cook_timer SET status='cancelled', updated_at=? WHERE id=? AND status IN ('running','paused')", [ctx.now(), id])
    },

    /** Add time to a running or paused timer ("+1 min"). */
    async extendTimer(id: string, addSec: number, at = ctx.now()): Promise<CookTimer | null> {
      const t = await this.getTimer(id)
      if (!t) return null
      if (t.status === 'running') await db.run('UPDATE cook_timer SET ends_at=?, duration_sec=duration_sec+?, updated_at=? WHERE id=?', [(t.endsAt ?? at) + addSec * 1000, addSec, ctx.now(), id])
      else if (t.status === 'paused') await db.run('UPDATE cook_timer SET remaining_sec=?, duration_sec=duration_sec+?, updated_at=? WHERE id=?', [(t.remainingSec ?? 0) + addSec, addSec, ctx.now(), id])
      else if (t.status === 'done') await db.run("UPDATE cook_timer SET status='running', ends_at=?, duration_sec=duration_sec+?, updated_at=? WHERE id=?", [at + addSec * 1000, addSec, ctx.now(), id])
      return this.getTimer(id)
    },

    /**
     * "Done early": a running timer becomes done now, with `duration_sec` = how long it really ran (pauses excluded);
     * a paused one becomes done with `duration_sec - remaining_sec`. A timer that is already done or cancelled is left as it is.
     */
    async finishTimerEarly(id: string, at = ctx.now()): Promise<CookTimer | null> {
      const t = await this.getTimer(id)
      if (!t) return null
      if (t.status === 'running') {
        const left = remainingSec(t, at)
        const ran = Math.max(0, Math.round(t.durationSec - left))
        const end = Math.min(at, t.endsAt ?? at)
        await db.run("UPDATE cook_timer SET status='done', duration_sec=?, ends_at=?, remaining_sec=NULL, updated_at=? WHERE id=?", [ran, end, ctx.now(), id])
      } else if (t.status === 'paused') {
        const ran = Math.max(0, Math.round(t.durationSec - (t.remainingSec ?? t.durationSec)))
        await db.run("UPDATE cook_timer SET status='done', duration_sec=?, ends_at=?, remaining_sec=NULL, updated_at=? WHERE id=?", [ran, at, ctx.now(), id])
      }
      return this.getTimer(id)
    },

    /** Every timer of a session, done and cancelled included, in start order ("Last time" reads it). Statuses are as stored. */
    async sessionTimers(sessionId: string): Promise<CookTimer[]> {
      const rows = await db.all('SELECT * FROM cook_timer WHERE deleted=0 AND session_id=? ORDER BY started_at, id', [sessionId])
      return rows.map(timerOf)
    },

    /** Running and paused timers, with the status resolved against `now`. */
    async timers(sessionId?: string | null, now = ctx.now()): Promise<Array<CookTimer & { remaining: number }>> {
      const rows = sessionId
        ? await db.all("SELECT * FROM cook_timer WHERE deleted=0 AND session_id=? AND status IN ('running','paused','done') ORDER BY started_at", [sessionId])
        : await db.all("SELECT * FROM cook_timer WHERE deleted=0 AND status IN ('running','paused') ORDER BY started_at")
      return rows.map(timerOf).map((t) => ({ ...t, status: effectiveStatus(t, now), remaining: remainingSec(t, now) }))
    },

    /** Write down timers whose time has passed; returns them so the UI can alert once. */
    async expireDue(now = ctx.now()): Promise<CookTimer[]> {
      const rows = await db.all("SELECT * FROM cook_timer WHERE deleted=0 AND status='running' AND ends_at <= ?", [now])
      for (const r of rows) await db.run("UPDATE cook_timer SET status='done', updated_at=? WHERE id=?", [ctx.now(), r.id as string])
      return rows.map((r) => timerOf({ ...r, status: 'done' }))
    },
  }
}
export type CookRepo = ReturnType<typeof createCookRepo>
