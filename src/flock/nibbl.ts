// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** "Log in Nibbl": one serving of a cooked meal, sent as `recpy.meal_cooked`. Pure core: repos and link come in. */
import type { Repos } from '../data/repo'
import { nibblEventForSession } from '../plan/service'
import type { PantriLink } from './link.types'

export type NibblResult = 'sent' | 'already' | 'not_installed' | 'rejected' | 'unavailable'

/**
 * Send at most once per cook session: `done` holds the sessions already sent (or in flight) in this app run,
 * and Nibbl dedupes on the event's `sourceRef` as well. A rejected send frees the session for another try.
 */
export async function logCookInNibbl(
  deps: { repos: Repos; link: PantriLink; done: Set<string> },
  o: { sessionId: string; now: number },
): Promise<NibblResult> {
  if (deps.done.has(o.sessionId)) return 'already'
  deps.done.add(o.sessionId)
  try {
    if (!(await deps.link.installed())) {
      deps.done.delete(o.sessionId)
      return 'not_installed'
    }
    const event = await nibblEventForSession(deps.repos, o.sessionId, { servingsEaten: 1, now: o.now })
    if (!event) {
      deps.done.delete(o.sessionId)
      return 'unavailable'
    }
    const res = await deps.link.send(JSON.stringify(event))
    if (res === 'delivered') return 'sent'
    deps.done.delete(o.sessionId)
    return res
  } catch {
    deps.done.delete(o.sessionId)
    return 'rejected'
  }
}

/** Sessions logged during this app run (the finish screen's guard). */
export const loggedCooks = new Set<string>()
