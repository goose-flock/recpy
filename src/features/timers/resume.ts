// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Called once from the root layout at start and on every resume: settles timers whose time passed, applies the card
 * actions tapped while Recpy was closed, then lets the system cards catch up.
 *
 * It also installs, once, the listener for card actions tapped while Recpy is open, so they reach the database on every
 * screen, not only in Cook.
 */
import type { Repos } from '../../data/repo'
import { applyTimerActions } from './applyActions'
import { acknowledgeTimers, notifyTimersChanged } from './timersState'
import { syncTimerAlerts } from './service'
import { TimerAlerts } from './TimerAlerts'

export { applyTimerActions }

let listening: { repos: Repos; off: () => void } | null = null

function listen(repos: Repos): void {
  if (listening?.repos === repos) return
  listening?.off()
  const off = TimerAlerts.onAction((a) => {
    void applyTimerActions(repos, [a])
      .then(() => syncTimerAlerts(repos))
      .then(notifyTimersChanged)
      .catch(() => {})
  })
  listening = { repos, off }
}

export async function resumeTimers(repos: Repos, now: number = Date.now()): Promise<void> {
  listen(repos)
  const expired = await repos.cook.expireDue(now)
  await applyTimerActions(repos, await TimerAlerts.drainActions())
  // Opening Recpy is seeing what ran out: the ring stops and the done timers leave the cards.
  acknowledgeTimers(expired.map((t) => t.id))
  const session = await repos.cook.active()
  if (session) acknowledgeTimers((await repos.cook.sessionTimers(session.id)).filter((t) => t.status === 'done').map((t) => t.id))
  await syncTimerAlerts(repos, now)
  notifyTimersChanged()
}
