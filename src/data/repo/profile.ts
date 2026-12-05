// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import { type Ctx, type RepoOptions, fromJson, makeCtx, nn, toJson, upsert } from './base'
import { DEFAULT_SETTINGS, type Profile, type Settings } from '../types'
import { normalizeItemKey } from '../../lib/item'
import type { Aisle } from '../../lib/foods'
import { LOOK_KEY, parseLook } from '../../lib/look'

const PROFILE_ID = 'me'

/** Settings whose stored key is not their field name: the Look is shared by every Flock app, so its key says so. */
export const SETTING_IDS: Partial<Record<keyof Settings, string>> = { look: LOOK_KEY }
const idOf = (k: string): string => SETTING_IDS[k as keyof Settings] ?? k
const FIELD_OF = new Map(Object.keys(DEFAULT_SETTINGS).map((k) => [idOf(k), k]))

export function createProfileRepo(db: Db, opts?: RepoOptions) {
  const ctx: Ctx = makeCtx(db, opts)

  async function getProfile(): Promise<Profile> {
    const r = await db.get('SELECT * FROM profile WHERE id=? AND deleted=0', [PROFILE_ID])
    if (!r) return { name: null, householdSize: 2, diets: [], allergens: [], dislikes: [], equipment: [], cuisines: {} }
    return {
      name: nn(r.name as string | null) ?? null, householdSize: r.household_size as number,
      diets: fromJson(r.diets, [] as string[]), allergens: fromJson(r.allergens, [] as string[]), dislikes: fromJson(r.dislikes, [] as string[]),
      equipment: fromJson(r.equipment, [] as string[]), cuisines: fromJson(r.cuisines, {} as Record<string, number>),
    }
  }

  async function getSettings(): Promise<Settings> {
    const rows = await db.all('SELECT id, value FROM setting WHERE deleted=0')
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
    for (const r of rows) {
      const k = FIELD_OF.get(r.id as string)
      if (k) out[k] = fromJson(r.value, out[k])
    }
    out.look = parseLook(out.look)
    return out as unknown as Settings
  }

  return {
    getProfile,
    getSettings,

    async saveProfile(patch: Partial<Profile>): Promise<Profile> {
      const p = { ...(await getProfile()), ...patch }
      await upsert(ctx, 'profile', {
        id: PROFILE_ID, name: p.name, household_size: p.householdSize, diets: toJson(p.diets), allergens: toJson(p.allergens),
        dislikes: toJson(p.dislikes), equipment: toJson(p.equipment), cuisines: toJson(p.cuisines),
      })
      return getProfile()
    },

    async saveSettings(patch: Partial<Settings>): Promise<Settings> {
      for (const [k, v] of Object.entries(patch)) {
        if (k in DEFAULT_SETTINGS && v !== undefined) await upsert(ctx, 'setting', { id: idOf(k), value: toJson(v) })
      }
      return getSettings()
    },

    /** The user's own aisle corrections, keyed by item key. */
    async aisleOverrides(): Promise<Record<string, { aisle: Aisle; shelf?: string }>> {
      const rows = await db.all('SELECT * FROM item_aisle WHERE deleted=0')
      return Object.fromEntries(rows.map((r) => [r.id as string, { aisle: r.aisle as Aisle, ...(r.shelf ? { shelf: r.shelf as string } : {}) }]))
    },

    async setAisle(itemName: string, aisle: Aisle, shelf?: string): Promise<void> {
      await upsert(ctx, 'item_aisle', { id: normalizeItemKey(itemName), aisle, shelf: shelf ?? null })
    },
  }
}
export type ProfileRepo = ReturnType<typeof createProfileRepo>
