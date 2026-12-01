// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * "Delete everything": every table in SYNC_TABLES is emptied (rows are deleted, not marked), the
 * picture folder goes, and the timer alerts are cleared so nothing rings afterwards. The schema version stays.
 */
import type { Db } from '../../data/db'
import { SYNC_TABLES } from '../../data/repo/base'
import type { TimerAlertsApi } from '../timers/timerTypes'
import type { Files } from '../files/types'

export async function resetAll(db: Db, deps: { alerts: Pick<TimerAlertsApi, 'sync'>; files: Pick<Files, 'clearImages'>; now?: number }): Promise<void> {
  // First the alerts, so a timer that was about to ring does not.
  deps.alerts.sync([], deps.now ?? Date.now())
  // Children before parents: SYNC_TABLES lists parents first.
  await db.transaction(async () => {
    for (const table of [...SYNC_TABLES].reverse()) await db.run(`DELETE FROM ${table}`)
  })
  await deps.files.clearImages()
}
