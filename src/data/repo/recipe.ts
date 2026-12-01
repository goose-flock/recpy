// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db, Row, SqlValue } from '../db'
import { type Ctx, type RepoOptions, bool, fromJson, makeCtx, newId, nn, placeholders, softDelete, toJson, upsert, normalizeName } from './base'
import { normalizeItemKey } from '../../lib/item'
import { type ParsedIngredient, parseIngredientLine } from '../../import/ingredient-line'
import { detectTimers } from '../../import/steps'
import type { DeclaredNutrition, Recipe, RecipeIngredient, RecipeStep, RecipeSummary, StepTimer } from '../types'

export interface IngredientInput {
  group?: string | null
  /** Either a line to parse or an already parsed ingredient. */
  line?: string
  parsed?: ParsedIngredient
}

export interface StepInput {
  text: string
  section?: string | null
  /** Detected from the text when omitted. */
  timers?: StepTimer[]
}

export interface RecipeInput {
  title: string
  description?: string | null
  source?: string
  sourceUrl?: string | null
  externalId?: string | null
  imageUrl?: string | null
  author?: string | null
  cuisine?: string | null
  category?: string | null
  servings?: number
  servingsMax?: number | null
  yieldLabel?: string | null
  prepSec?: number | null
  cookSec?: number | null
  totalSec?: number | null
  difficulty?: string | null
  nutrition?: DeclaredNutrition | null
  equipment?: string[]
  tags?: string[]
  notes?: string | null
  rating?: number | null
  ingredients?: IngredientInput[]
  steps?: StepInput[]
}

export type RecipeOrder = 'recent' | 'title' | 'cooked' | 'quick'

export interface RecipeQuery {
  search?: string
  tag?: string
  cuisine?: string
  favorite?: boolean
  maxMinutes?: number
  order?: RecipeOrder
  limit?: number
  offset?: number
}

const summaryOf = (r: Row, tags: string[]): RecipeSummary => ({
  id: r.id as string,
  title: r.title as string,
  description: nn(r.description as string | null) ?? null,
  source: r.source as string,
  sourceUrl: nn(r.source_url as string | null) ?? null,
  imageUrl: nn(r.image_url as string | null) ?? null,
  cuisine: nn(r.cuisine as string | null) ?? null,
  category: nn(r.category as string | null) ?? null,
  servings: r.servings as number,
  prepSec: nn(r.prep_sec as number | null) ?? null,
  cookSec: nn(r.cook_sec as number | null) ?? null,
  totalSec: nn(r.total_sec as number | null) ?? null,
  difficulty: nn(r.difficulty as string | null) ?? null,
  rating: nn(r.rating as number | null) ?? null,
  favorite: bool(r.favorite),
  wouldCookAgain: r.would_cook_again == null ? null : bool(r.would_cook_again),
  lastCookedAt: nn(r.last_cooked_at as number | null) ?? null,
  cookCount: r.cook_count as number,
  tags,
  updatedAt: r.updated_at as number,
})

const ingredientOf = (r: Row): RecipeIngredient => ({
  id: r.id as string,
  position: r.position as number,
  group: nn(r.group_label as string | null) ?? null,
  raw: r.raw as string,
  quantity: nn(r.quantity as number | null) ?? null,
  quantityMax: nn(r.quantity_max as number | null) ?? null,
  unit: nn(r.unit as string | null) ?? null,
  item: r.item as string,
  itemKey: r.item_key as string,
  prep: nn(r.prep as string | null) ?? null,
  note: nn(r.note as string | null) ?? null,
  optional: bool(r.optional),
  package: r.package_quantity == null || r.package_unit == null ? null : { quantity: r.package_quantity as number, unit: r.package_unit as string },
  confidence: r.confidence as number,
})

const stepOf = (r: Row): RecipeStep => ({
  id: r.id as string,
  position: r.position as number,
  section: nn(r.section as string | null) ?? null,
  instruction: r.instruction as string,
  timers: fromJson(r.timers, [] as StepTimer[]),
})

export function createRecipeRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function tagsFor(ids: string[]): Promise<Map<string, string[]>> {
    const m = new Map<string, string[]>()
    if (ids.length === 0) return m
    const rows = await db.all(`SELECT recipe_id, tag FROM recipe_tag WHERE deleted=0 AND recipe_id IN (${placeholders(ids.length)}) ORDER BY tag`, ids)
    for (const r of rows) {
      const k = r.recipe_id as string
      m.set(k, [...(m.get(k) ?? []), r.tag as string])
    }
    return m
  }

  async function writeChildren(id: string, input: RecipeInput, replace: boolean): Promise<void> {
    if (input.ingredients) {
      if (replace) await softDelete(ctx, 'recipe_ingredient', 'recipe_id=?', [id])
      let pos = 0
      for (const ing of input.ingredients) {
        const p = ing.parsed ?? parseIngredientLine(ing.line ?? '')
        if (!p.item && !p.raw.trim()) continue
        await upsert(ctx, 'recipe_ingredient', {
          id: newId('ri'), recipe_id: id, position: pos++, group_label: ing.group ?? null, raw: p.raw,
          quantity: p.quantity, quantity_max: p.quantityMax, unit: p.unit, item: p.item || p.raw, item_key: p.itemKey || normalizeName(p.raw),
          prep: p.prep, note: p.note, optional: p.optional ? 1 : 0,
          package_quantity: p.package?.quantity ?? null, package_unit: p.package?.unit ?? null, confidence: p.confidence,
        })
      }
    }
    if (input.steps) {
      if (replace) await softDelete(ctx, 'recipe_step', 'recipe_id=?', [id])
      let pos = 0
      for (const s of input.steps) {
        if (!s.text.trim()) continue
        await upsert(ctx, 'recipe_step', {
          id: newId('rs'), recipe_id: id, position: pos++, section: s.section ?? null, instruction: s.text,
          timers: toJson(s.timers ?? detectTimers(s.text)),
        })
      }
    }
    if (input.tags) {
      if (replace) await softDelete(ctx, 'recipe_tag', 'recipe_id=?', [id])
      for (const raw of new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))) {
        await upsert(ctx, 'recipe_tag', { id: `${id}:${raw}`, recipe_id: id, tag: raw })
      }
    }
  }

  /** SQL: `col` names a recipe id that has no live recipe. */
  const orphan = (col: string) => `${col} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM recipe r WHERE r.id=${col} AND r.deleted=0)`

  /** Settle every row that points at a recipe that is gone (only `recipeId`'s, when given). Run inside a transaction. */
  async function settleOrphans(recipeId?: string): Promise<{ entries: number; detached: number; sessions: number }> {
    const only = recipeId ? ' AND recipe_id=?' : ''
    const args: SqlValue[] = recipeId ? [recipeId] : []
    const detached = (await db.run(
      `UPDATE meal_plan_entry SET recipe_id=NULL, updated_at=? WHERE deleted=0 AND status='cooked' AND trim(coalesce(title,''))<>'' AND ${orphan('recipe_id')}${only}`,
      [ctx.now(), ...args],
    )).changes
    const entries = await softDelete(ctx, 'meal_plan_entry', `${orphan('recipe_id')}${only}`, args)
    const open = `deleted=0 AND phase IN ('prep','cooking') AND ${orphan('recipe_id')}${only}`
    await db.run(
      `UPDATE cook_timer SET status='cancelled', updated_at=? WHERE deleted=0 AND status IN ('running','paused') AND session_id IN (SELECT id FROM cook_session WHERE ${open})`,
      [ctx.now(), ...args],
    )
    const sessions = (await db.run(`UPDATE cook_session SET phase='abandoned', completed_at=?, updated_at=? WHERE ${open}`, [ctx.now(), ctx.now(), ...args])).changes
    return { entries, detached, sessions }
  }

  function columns(input: RecipeInput, existing?: Row): Record<string, SqlValue> {
    const pick = <T extends SqlValue>(v: T | undefined, col: string, fallback: T): T =>
      v !== undefined ? v : existing ? (existing[col] as T) : fallback
    const nutrition = input.nutrition !== undefined ? (input.nutrition ? toJson(input.nutrition) : null) : existing ? (existing.nutrition as string | null) : null
    return {
      title: input.title,
      normalized_title: normalizeName(input.title),
      description: pick(input.description ?? undefined, 'description', null),
      source: pick(input.source, 'source', 'manual'),
      source_url: pick(input.sourceUrl ?? undefined, 'source_url', null),
      external_id: pick(input.externalId ?? undefined, 'external_id', null),
      image_url: pick(input.imageUrl ?? undefined, 'image_url', null),
      author: pick(input.author ?? undefined, 'author', null),
      cuisine: pick(input.cuisine ?? undefined, 'cuisine', null),
      category: pick(input.category ?? undefined, 'category', null),
      servings: pick(input.servings, 'servings', 4),
      servings_max: pick(input.servingsMax ?? undefined, 'servings_max', null),
      yield_label: pick(input.yieldLabel ?? undefined, 'yield_label', null),
      prep_sec: pick(input.prepSec ?? undefined, 'prep_sec', null),
      cook_sec: pick(input.cookSec ?? undefined, 'cook_sec', null),
      total_sec: pick(input.totalSec ?? undefined, 'total_sec', null),
      difficulty: pick(input.difficulty ?? undefined, 'difficulty', null),
      nutrition,
      equipment: input.equipment ? toJson(input.equipment) : existing ? (existing.equipment as string) : '[]',
      rating: pick(input.rating ?? undefined, 'rating', null),
      notes: pick(input.notes ?? undefined, 'notes', null),
    }
  }

  async function get(id: string): Promise<Recipe | null> {
    const r = await db.get('SELECT * FROM recipe WHERE id=? AND deleted=0', [id])
    if (!r) return null
    const [tags, ings, steps] = await Promise.all([
      tagsFor([id]),
      db.all('SELECT * FROM recipe_ingredient WHERE recipe_id=? AND deleted=0 ORDER BY position', [id]),
      db.all('SELECT * FROM recipe_step WHERE recipe_id=? AND deleted=0 ORDER BY position', [id]),
    ])
    return {
      ...summaryOf(r, tags.get(id) ?? []),
      author: nn(r.author as string | null) ?? null,
      servingsMax: nn(r.servings_max as number | null) ?? null,
      yieldLabel: nn(r.yield_label as string | null) ?? null,
      nutrition: fromJson<DeclaredNutrition | null>(r.nutrition, null),
      equipment: fromJson(r.equipment, [] as string[]),
      notes: nn(r.notes as string | null) ?? null,
      ingredients: ings.map(ingredientOf),
      steps: steps.map(stepOf),
    }
  }

  return {
    get,

    async getMany(ids: string[]): Promise<Recipe[]> {
      const out: Recipe[] = []
      for (const id of ids) {
        const r = await get(id)
        if (r) out.push(r)
      }
      return out
    },

    /** Every recipe with its ingredients, for the planner and matching (a personal library is small). */
    async all(): Promise<Recipe[]> {
      const rows = await db.all('SELECT id FROM recipe WHERE deleted=0 ORDER BY normalized_title')
      const out: Recipe[] = []
      for (const r of rows) {
        const rec = await get(r.id as string)
        if (rec) out.push(rec)
      }
      return out
    },

    async create(input: RecipeInput): Promise<Recipe> {
      // deterministic for imports with an external id, so two devices importing the same recipe converge on one row
      const id = input.externalId ? `rc:${input.source ?? 'manual'}:${input.externalId}` : newId('rc')
      await ctx.db.transaction(async () => {
        await upsert(ctx, 'recipe', { id, ...columns(input), favorite: 0, cook_count: 0 })
        await writeChildren(id, input, false)
      })
      return (await get(id))!
    },

    /** Patch scalar fields; ingredients, steps and tags are replaced only when given. */
    async update(id: string, input: Partial<RecipeInput>): Promise<Recipe | null> {
      const cur = await db.get('SELECT * FROM recipe WHERE id=? AND deleted=0', [id])
      if (!cur) return null
      await ctx.db.transaction(async () => {
        const merged: RecipeInput = { title: input.title ?? (cur.title as string), ...input }
        await upsert(ctx, 'recipe', {
          id, ...columns(merged, cur), favorite: cur.favorite as number, cook_count: cur.cook_count as number,
          last_cooked_at: (cur.last_cooked_at as number | null) ?? null, would_cook_again: (cur.would_cook_again as number | null) ?? null,
        })
        await writeChildren(id, input as RecipeInput, true)
      })
      return get(id)
    },

    /**
     * Delete a recipe and everything that points at it, in one transaction: its children, its planned and skipped
     * plan entries, and any open cook session. Cooked entries are history, so they stay and keep the recipe's real
     * title (see `sweepOrphans`). Nothing is left that shows as a nameless "Recipe".
     */
    async remove(id: string): Promise<boolean> {
      let n = 0
      await ctx.db.transaction(async () => {
        const cur = await db.get<{ title: string }>('SELECT title FROM recipe WHERE id=? AND deleted=0', [id])
        if (!cur) return
        // snapshot the title first: a cooked entry outlives the recipe and must still say what was cooked
        await db.run("UPDATE meal_plan_entry SET title=?, updated_at=? WHERE deleted=0 AND recipe_id=? AND status='cooked'", [cur.title, ctx.now(), id])
        n = await softDelete(ctx, 'recipe', 'id=?', [id])
        for (const t of ['recipe_ingredient', 'recipe_step', 'recipe_tag', 'recipe_note']) await softDelete(ctx, t, 'recipe_id=?', [id])
        await settleOrphans(id)
      })
      return n > 0
    },

    /**
     * One-time cleanup, safe to run any time and as often as you like: it touches only rows whose recipe id has no live
     * recipe. Planned and skipped plan entries are removed; cooked ones with a title are kept as plain, named meals;
     * cooked ones with no title are removed (nothing says what they were); open cook sessions are abandoned.
     */
    async sweepOrphans(): Promise<{ entries: number; detached: number; sessions: number }> {
      let out = { entries: 0, detached: 0, sessions: 0 }
      await ctx.db.transaction(async () => {
        out = await settleOrphans()
      })
      return out
    },

    async list(q: RecipeQuery = {}): Promise<RecipeSummary[]> {
      const where: string[] = ['r.deleted=0']
      const params: SqlValue[] = []
      if (q.search?.trim()) {
        const like = `%${q.search.trim().toLowerCase()}%`
        const nk = `%${normalizeItemKey(q.search) || normalizeName(q.search)}%`
        where.push(`(lower(r.title) LIKE ? OR r.normalized_title LIKE ? OR lower(coalesce(r.description,'')) LIKE ? OR lower(coalesce(r.cuisine,'')) LIKE ?
          OR EXISTS (SELECT 1 FROM recipe_tag t WHERE t.recipe_id=r.id AND t.deleted=0 AND t.tag LIKE ?)
          OR EXISTS (SELECT 1 FROM recipe_ingredient i WHERE i.recipe_id=r.id AND i.deleted=0 AND (i.item_key LIKE ? OR lower(i.item) LIKE ?)))`)
        params.push(like, nk, like, like, like, nk, like)
      }
      if (q.tag) {
        where.push('EXISTS (SELECT 1 FROM recipe_tag t WHERE t.recipe_id=r.id AND t.deleted=0 AND t.tag=?)')
        params.push(q.tag.toLowerCase())
      }
      if (q.cuisine) {
        where.push('lower(r.cuisine)=?')
        params.push(q.cuisine.toLowerCase())
      }
      if (q.favorite) where.push('r.favorite=1')
      if (q.maxMinutes !== undefined) {
        where.push('coalesce(r.total_sec, coalesce(r.prep_sec,0)+coalesce(r.cook_sec,0)) <= ?')
        params.push(q.maxMinutes * 60)
      }
      const order =
        q.order === 'title' ? 'r.normalized_title'
        : q.order === 'cooked' ? 'coalesce(r.last_cooked_at,0) DESC, r.normalized_title'
        : q.order === 'quick' ? 'coalesce(r.total_sec, nullif(coalesce(r.prep_sec,0)+coalesce(r.cook_sec,0),0), 999999), r.normalized_title'
        : 'r.updated_at DESC, r.id'
      const rows = await db.all(
        `SELECT r.* FROM recipe r WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,
        [...params, q.limit ?? 200, q.offset ?? 0],
      )
      const tags = await tagsFor(rows.map((r) => r.id as string))
      return rows.map((r) => summaryOf(r, tags.get(r.id as string) ?? []))
    },

    async count(): Promise<number> {
      return (await db.get<{ n: number }>('SELECT count(*) AS n FROM recipe WHERE deleted=0'))?.n ?? 0
    },

    /** A recipe previously imported from the same source, for idempotent re-import. */
    async findImported(source: string, externalId: string | null, sourceUrl: string | null, title: string): Promise<string | null> {
      if (externalId) {
        const r = await db.get<{ id: string }>('SELECT id FROM recipe WHERE deleted=0 AND source=? AND external_id=?', [source, externalId])
        if (r) return r.id
      }
      if (sourceUrl) {
        const r = await db.get<{ id: string }>('SELECT id FROM recipe WHERE deleted=0 AND source_url=?', [sourceUrl])
        if (r) return r.id
      }
      const r = await db.get<{ id: string }>('SELECT id FROM recipe WHERE deleted=0 AND source=? AND normalized_title=? AND source_url IS NULL AND external_id IS NULL', [source, normalizeName(title)])
      return r?.id ?? null
    },

    async setFavorite(id: string, favorite: boolean): Promise<void> {
      await db.run('UPDATE recipe SET favorite=?, updated_at=? WHERE id=? AND deleted=0', [favorite ? 1 : 0, ctx.now(), id])
    },

    /** "Don't suggest it again": false keeps the recipe out of Tonight and the week; null clears it ("Suggest again"). */
    async setWouldCookAgain(id: string, value: boolean | null): Promise<void> {
      await db.run('UPDATE recipe SET would_cook_again=?, updated_at=? WHERE id=? AND deleted=0', [value == null ? null : value ? 1 : 0, ctx.now(), id])
    },

    async setRating(id: string, rating: number | null): Promise<void> {
      await db.run('UPDATE recipe SET rating=?, updated_at=? WHERE id=? AND deleted=0', [rating, ctx.now(), id])
    },

    /** Called when a cook session finishes. */
    async recordCooked(id: string, at: number, feedback: { rating?: number | null; wouldCookAgain?: boolean | null } = {}): Promise<void> {
      await db.run(
        `UPDATE recipe SET last_cooked_at=?, cook_count=cook_count+1,
           rating=coalesce(?, rating), would_cook_again=coalesce(?, would_cook_again), updated_at=? WHERE id=? AND deleted=0`,
        [at, feedback.rating ?? null, feedback.wouldCookAgain == null ? null : feedback.wouldCookAgain ? 1 : 0, ctx.now(), id],
      )
    },

    async addNote(recipeId: string, text: string, at = ctx.now()): Promise<string> {
      const id = newId('rn')
      await upsert(ctx, 'recipe_note', { id, recipe_id: recipeId, at, text })
      return id
    },

    async notes(recipeId: string): Promise<Array<{ id: string; at: number; text: string }>> {
      const rows = await db.all('SELECT * FROM recipe_note WHERE recipe_id=? AND deleted=0 ORDER BY at DESC', [recipeId])
      return rows.map((r) => ({ id: r.id as string, at: r.at as number, text: r.text as string }))
    },

    async allTags(): Promise<Array<{ tag: string; count: number }>> {
      const rows = await db.all('SELECT tag, count(*) AS n FROM recipe_tag WHERE deleted=0 GROUP BY tag ORDER BY n DESC, tag')
      return rows.map((r) => ({ tag: r.tag as string, count: r.n as number }))
    },
  }
}
export type RecipeRepo = ReturnType<typeof createRecipeRepo>
