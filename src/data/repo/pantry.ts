// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, bool, makeCtx, newId, nn, softDelete, upsert } from './base'
import { parseIngredientLine } from '../../import/ingredient-line'
import { normalizeItemKey } from '../../lib/item'
import { addDays } from '../../plan/dates'
import type { PantryItem } from '../types'

export interface PantryInput {
  name: string
  quantity?: number | null
  unit?: string | null
  location?: PantryItem['location']
  expiresOn?: string | null
  useSoon?: boolean
  note?: string | null
}

const itemOf = (r: Record<string, unknown>): PantryItem => ({
  id: r.id as string,
  name: r.name as string,
  itemKey: r.item_key as string,
  quantity: nn(r.quantity as number | null) ?? null,
  unit: nn(r.unit as string | null) ?? null,
  location: r.location as PantryItem['location'],
  expiresOn: nn(r.expires_on as string | null) ?? null,
  useSoon: bool(r.use_soon),
  note: nn(r.note as string | null) ?? null,
})

/** The fridge and pantry: what is in the house, for matching and for the shopping list. */
export function createPantryRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  return {
    async add(input: PantryInput): Promise<PantryItem> {
      const id = newId('pi')
      await upsert(ctx, 'pantry_item', {
        id, name: input.name.trim(), item_key: normalizeItemKey(input.name), quantity: input.quantity ?? null, unit: input.unit ?? null,
        location: input.location ?? 'fridge', expires_on: input.expiresOn ?? null, use_soon: input.useSoon ? 1 : 0, note: input.note ?? null,
      })
      return (await this.get(id))!
    },

    /** "2 cups milk", "half a cabbage": the same parser as recipes. */
    async addFromLine(line: string, extra: Pick<PantryInput, 'location' | 'expiresOn' | 'useSoon'> = {}): Promise<PantryItem | null> {
      const p = parseIngredientLine(line)
      if (!p.item) return null
      return this.add({ name: p.item, quantity: p.quantity, unit: p.unit, ...extra })
    },

    async get(id: string): Promise<PantryItem | null> {
      const r = await db.get('SELECT * FROM pantry_item WHERE id=? AND deleted=0', [id])
      return r ? itemOf(r) : null
    },

    async list(location?: PantryItem['location']): Promise<PantryItem[]> {
      const rows = location
        ? await db.all('SELECT * FROM pantry_item WHERE deleted=0 AND location=? ORDER BY use_soon DESC, coalesce(expires_on,\'9999\'), name', [location])
        : await db.all('SELECT * FROM pantry_item WHERE deleted=0 ORDER BY use_soon DESC, coalesce(expires_on,\'9999\'), name')
      return rows.map(itemOf)
    },

    async update(id: string, patch: Partial<PantryInput>): Promise<PantryItem | null> {
      const cur = await this.get(id)
      if (!cur) return null
      const name = patch.name ?? cur.name
      await upsert(ctx, 'pantry_item', {
        id, name, item_key: normalizeItemKey(name),
        quantity: patch.quantity !== undefined ? patch.quantity : cur.quantity, unit: patch.unit !== undefined ? patch.unit : cur.unit,
        location: patch.location ?? cur.location, expires_on: patch.expiresOn !== undefined ? patch.expiresOn : cur.expiresOn,
        use_soon: (patch.useSoon ?? cur.useSoon) ? 1 : 0, note: patch.note !== undefined ? patch.note : cur.note,
      })
      return this.get(id)
    },

    async remove(id: string): Promise<boolean> {
      return (await softDelete(ctx, 'pantry_item', 'id=?', [id])) > 0
    },

    /** Use some of an item; removes it when nothing is left. Returns the item or null if gone. */
    async consume(id: string, quantity: number): Promise<PantryItem | null> {
      const cur = await this.get(id)
      if (!cur) return null
      if (cur.quantity === null || cur.quantity - quantity <= 1e-9) {
        await this.remove(id)
        return null
      }
      return this.update(id, { quantity: cur.quantity - quantity })
    },

    /** Flagged "use soon" or expiring within `withinDays` of `today` (YYYY-MM-DD). */
    async useSoon(today: string, withinDays = 3): Promise<PantryItem[]> {
      const cutoff = addDays(today, withinDays)
      const rows = await db.all(
        'SELECT * FROM pantry_item WHERE deleted=0 AND (use_soon=1 OR (expires_on IS NOT NULL AND expires_on <= ?)) ORDER BY coalesce(expires_on,\'9999\'), name',
        [cutoff],
      )
      return rows.map(itemOf)
    },
  }
}
export type PantryRepo = ReturnType<typeof createPantryRepo>
