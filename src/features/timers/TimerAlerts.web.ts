// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Web: no foreground service and no lock screen; timers are in-page only ("On Android" note in You). */
import type { TimerAlertsApi } from './timerTypes'

export const TimerAlerts: TimerAlertsApi = {
  sync: () => {},
  drainActions: async () => [],
  onAction: () => () => {},
  ensurePermission: async () => true,
}

export type { TimerCard, TimerAction, TimerAlertsApi } from './timerTypes'
