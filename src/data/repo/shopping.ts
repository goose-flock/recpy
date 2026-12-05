// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, bool, fromJson, makeCtx, newId, nn, softDelete, toJson, upsert } from './base'
import type { ShoppingLine, ShoppingProjection } from '../../plan/shopping'

export interface SavedListItem {
  id: string
  lineKey: string
  itemKey: string
  name: string
  quantity: number | null
  unit: string | null
  aisle: string
  shelf: string | null
  position: number
  checked: boolean
  optional: boolean
  recipes: Array<{ recipeId: string; title: string }>
  note: string | null
}

export interface SavedList {
  id: string
  planId: string | null
  name: string
  createdAt: number
  handoffId: string | null
  handedOffAt: number | null
  unitSystem: 'metric' | 'us'
  items: SavedListItem[]
}

/** What a cleared line is remembered by: its amount at the time (a line with no amount: its name, which carries the amounts of a merged line). */
const clearedMark = (it: { quantity: number | null; unit: string | null; name: string }): string => `cleared:${it.quantity ?? ''}|${it.unit ?? ''}|${it.quantity === null ? it.name : ''}`

/** True when a cleared mark still covers the line: the same unit and no more than was cleared (less is needed once a dinner is cooked, and it was already bought). */
function coveredByMark(mark: string, it: { quantity: number | null; unit: string | null; name: string }): boolean {
  const [q, unit, name] = [mark.slice('cleared:'.length, mark.indexOf('|')), mark.split('|')[1], mark.split('|').slice(2).join('|')]
  if ((unit || null) !== it.unit) return false
  if (q === '') return it.quantity === null && name === it.name
  return it.quantity !== null && it.quantity <= Number(q) + 1e-9
}

const itemOf = (r: Record<string, unknown>): SavedListItem => ({
  id: r.id as string,
  lineKey: r.line_key as string,
  itemKey: r.item_key as string,
  name: r.name as string,
  quantity: nn(r.quantity as number | null) ?? null,
  unit: nn(r.unit as string | null) ?? null,
  aisle: r.aisle as string,
  shelf: nn(r.shelf as string | null) ?? null,
  position: r.position as number,
  checked: bool(r.checked),
  optional: bool(r.optional),
  recipes: fromJson(r.recipes, []),
  note: nn(r.note as string | null) ?? null,
})

export function createShoppingRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function get(id: string): Promise<SavedList | null> {
    const l = await db.get('SELECT * FROM shopping_list WHERE id=? AND deleted=0', [id])
    if (!l) return null
    const items = await db.all('SELECT * FROM shopping_list_item WHERE list_id=? AND deleted=0 ORDER BY position', [id])
    return {
      id, planId: nn(l.plan_id as string | null) ?? null, name: l.name as string, createdAt: l.created_at as number,
      handoffId: nn(l.handoff_id as string | null) ?? null, handedOffAt: nn(l.handed_off_at as number | null) ?? null,
      unitSystem: l.unit_system as 'metric' | 'us', items: items.map(itemOf),
    }
  }

  return {
    get,

    /**
     * Save a projection as the list for a plan. Regenerating after the plan changed keeps
     * the ticks of lines that are still there (matched by lineKey); lines that vanished are
     * soft-deleted, new ones are unchecked.
     */
    async saveProjection(projection: ShoppingProjection, input: { name: string; planId?: string | null }): Promise<SavedList> {
      let listId = ''
      const existing = input.planId ? await db.get<{ id: string }>('SELECT id FROM shopping_list WHERE plan_id=? AND deleted=0 ORDER BY created_at DESC LIMIT 1', [input.planId]) : null
      await ctx.db.transaction(async () => {
        const checked = new Map<string, boolean>()
        const ids = new Map<string, string>()
        const cleared = new Map<string, string[]>()
        if (existing) {
          listId = existing.id
          const old = await db.all('SELECT id, line_key, checked FROM shopping_list_item WHERE list_id=? AND deleted=0', [listId])
          for (const o of old) {
            checked.set(o.line_key as string, bool(o.checked))
            ids.set(o.line_key as string, o.id as string)
          }
          // by-hand lines stay: they belong to the person, not to the plan
          await softDelete(ctx, 'shopping_list_item', "list_id=? AND line_key NOT LIKE 'manual:%'", [listId])
          for (const c of await db.all("SELECT line_key, note FROM shopping_list_item WHERE list_id=? AND deleted=1 AND note LIKE 'cleared:%'", [listId])) {
            cleared.set(c.line_key as string, [...(cleared.get(c.line_key as string) ?? []), c.note as string])
          }
          const cur = await db.get('SELECT * FROM shopping_list WHERE id=?', [listId])
          await upsert(ctx, 'shopping_list', {
            id: listId, plan_id: input.planId ?? null, name: input.name, created_at: cur!.created_at as number,
            handoff_id: (cur!.handoff_id as string | null) ?? null, handed_off_at: (cur!.handed_off_at as number | null) ?? null, unit_system: projection.unitSystem,
          })
        } else {
          listId = newId('sl')
          await upsert(ctx, 'shopping_list', {
            id: listId, plan_id: input.planId ?? null, name: input.name, created_at: ctx.now(), handoff_id: null, handed_off_at: null, unit_system: projection.unitSystem,
          })
        }
        let pos = 0
        for (const it of projection.items) {
          // a line the person cleared stays cleared until more of it is needed than they had cleared
          if (cleared.get(it.lineKey)?.some((m) => coveredByMark(m, it))) continue
          await insertItem(listId, it, pos++, checked.get(it.lineKey) ?? false, ids.get(it.lineKey))
        }
      })
      return (await get(listId))!
    },

    async forPlan(planId: string): Promise<SavedList | null> {
      const r = await db.get<{ id: string }>('SELECT id FROM shopping_list WHERE plan_id=? AND deleted=0 ORDER BY created_at DESC LIMIT 1', [planId])
      return r ? get(r.id) : null
    },

    async setChecked(itemId: string, checked: boolean): Promise<void> {
      await db.run('UPDATE shopping_list_item SET checked=?, updated_at=? WHERE id=? AND deleted=0', [checked ? 1 : 0, ctx.now(), itemId])
    },

    /**
     * Take the ticked lines off the list. A line from the plan is remembered as cleared, so regenerating the list does not
     * bring it back unless more of it is needed; a line added by hand is simply removed. Returns how many went.
     */
    async clearChecked(listId: string): Promise<number> {
      const rows = await db.all('SELECT * FROM shopping_list_item WHERE list_id=? AND checked=1 AND deleted=0', [listId])
      for (const r of rows) {
        const it = itemOf(r)
        if (it.lineKey.startsWith('manual:')) await softDelete(ctx, 'shopping_list_item', 'id=?', [it.id])
        else await db.run('UPDATE shopping_list_item SET deleted=1, note=?, updated_at=? WHERE id=?', [clearedMark(it), ctx.now(), it.id])
      }
      return rows.length
    },

    /** Add something by hand ("kitchen roll"): it stays when the list is regenerated from the plan. */
    async addManual(listId: string, name: string, aisle = 'Other'): Promise<SavedListItem> {
      const id = newId('si')
      const pos = ((await db.get<{ n: number }>('SELECT coalesce(max(position),-1)+1 AS n FROM shopping_list_item WHERE list_id=?', [listId]))?.n) ?? 0
      await upsert(ctx, 'shopping_list_item', {
        id, list_id: listId, line_key: `manual:${id}`, item_key: name.toLowerCase(), name, quantity: null, unit: null, aisle, shelf: null,
        position: pos, checked: 0, optional: 0, recipes: '[]', note: 'added by hand',
      })
      return itemOf((await db.get('SELECT * FROM shopping_list_item WHERE id=?', [id]))!)
    },

    async markHandedOff(listId: string, handoffId: string, at = ctx.now()): Promise<void> {
      await db.run('UPDATE shopping_list SET handoff_id=?, handed_off_at=?, updated_at=? WHERE id=? AND deleted=0', [handoffId, at, ctx.now(), listId])
    },
  }

  // (declared after return for readability)
  async function insertItem(listId: string, it: ShoppingLine, pos: number, checked: boolean, reuseId?: string): Promise<void> {
    await upsert(ctx, 'shopping_list_item', {
      id: reuseId ?? newId('si'), list_id: listId, line_key: it.lineKey, item_key: it.itemKey, name: it.name, quantity: it.quantity, unit: it.unit,
      aisle: it.aisle, shelf: it.shelf, position: pos, checked: checked ? 1 : 0, optional: it.optional ? 1 : 0, recipes: toJson(it.recipes),
      note: it.notes.length ? it.notes.join('; ') : null,
    })
  }
}
export type ShoppingRepo = ReturnType<typeof createShoppingRepo>
