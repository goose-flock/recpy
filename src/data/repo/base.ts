// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Repository helpers come from @goose/data-core; only the list of synced tables (and the two sync calls bound to it) is Recpy's own. */
import { applyRemote as applyRemoteRows, changedSince as changedSinceRows, type Ctx, type Row } from '@goose/data-core'

export {
  bool, fromJson, makeCtx, newId, nn, normalizeName, placeholders, softDelete, toJson, upsert,
  type Ctx, type RepoOptions,
} from '@goose/data-core'

export const SYNC_TABLES = [
  'recipe', 'recipe_ingredient', 'recipe_step', 'recipe_tag', 'recipe_note',
  'pantry_item', 'meal_plan', 'meal_plan_entry', 'cook_session', 'cook_session_step', 'cook_timer', 'item_aisle',
  'shopping_list', 'shopping_list_item', 'profile', 'setting',
] as const
export type SyncTable = (typeof SYNC_TABLES)[number]

/** Rows (including soft-deleted) changed after `since`, for the blob sync. */
export function changedSince(ctx: Ctx, since: number, tables: readonly SyncTable[] = SYNC_TABLES): Promise<Record<string, Row[]>> {
  return changedSinceRows(ctx, since, tables)
}

/** Apply rows pulled from sync: last-writer-wins on updated_at. */
export function applyRemote(ctx: Ctx, table: SyncTable, rows: Row[]): Promise<number> {
  return applyRemoteRows(ctx, table, rows)
}
