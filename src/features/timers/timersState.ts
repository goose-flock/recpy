// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Small shared state of the timer alerts, with no native import so tests can load it: the done timers the user has
 * seen (no card, no ring for them) and the "timers changed behind your back" signal screens listen to.
 */

/** Done timers the user has seen. In memory on purpose: after a restart opening Recpy is the seeing. */
const acknowledged = new Set<string>()

export function acknowledgeTimers(ids: Iterable<string>): void {
  for (const id of ids) acknowledged.add(id)
}

export function acknowledgedTimers(): ReadonlySet<string> {
  return acknowledged
}

/** Tests only. */
export function resetTimersState(): void {
  acknowledged.clear()
  listeners.clear()
}

type Listener = () => void
const listeners = new Set<Listener>()

/** Screens subscribe to learn that timers changed behind their back (a card action applied, a resume). */
export function onTimersChanged(cb: Listener): () => void {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

export function notifyTimersChanged(): void {
  listeners.forEach((l) => l())
}
