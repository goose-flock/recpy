// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Between the database and the system cards: builds the cards for the open session (`cards.ts`, `alertsCore.ts`) and
 * hands them to `TimerAlerts`. Everything that changes a timer ends with `syncTimerAlerts`.
 */
import type { Repos } from '../../data/repo'
import { cardsFor } from './cards'
import { TimerAlerts } from './TimerAlerts'
import type { TimerCard } from './timerTypes'

export { acknowledgeTimers, acknowledgedTimers, notifyTimersChanged, onTimersChanged } from './timersState'
export { cardsFor } from './cards'

/** Let the system cards (and the ring) catch up with the database. */
export async function syncTimerAlerts(repos: Repos, now: number = Date.now()): Promise<TimerCard[]> {
  const cards = await cardsFor(repos, now)
  TimerAlerts.sync(cards, now)
  return cards
}
