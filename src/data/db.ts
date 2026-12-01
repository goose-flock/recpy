// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Database access. The adapter interface, migration runner and drivers live in @goose/data-core;
 * this file binds them to Recpy's schema. Tests open an in-memory database through ./testDb.
 */
import { migrate as runMigrations, openMigrated, type Db } from '@goose/data-core'
import { openExpoDb } from '@goose/data-core/expo'
import { MIGRATIONS } from './schema'

export type { Db, Row, SqlValue } from '@goose/data-core'

/** Open the on-device database (expo-sqlite, WAL, foreign keys on) and migrate it. */
export function openDb(name = 'recpy.db'): Promise<Db> {
  return openMigrated(() => openExpoDb(name), MIGRATIONS)
}

/** Apply pending Recpy migrations to an open database; returns the schema version afterwards. */
export function migrate(db: Db): Promise<number> {
  return runMigrations(db, MIGRATIONS)
}
