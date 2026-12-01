// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The timer-alert seam: what Cook hands to the system and what comes back from its cards. */

export interface TimerCard {
  timerId: string
  recipeId: string
  recipeTitle: string
  /** "Simmer" */
  label: string
  /** "Step 4 of 7 · then stir in the spinach" */
  line: string
  /** "Stir in the spinach" */
  then: string
  status: 'running' | 'paused' | 'done'
  /** Absolute end time while running, else null. */
  endsAtMs: number | null
  remainingSec: number
  durationSec: number
}

export interface TimerAction {
  timerId: string
  kind: 'minus1' | 'plus1' | 'done'
  /** Epoch ms when the user tapped it. */
  at: number
}

export interface TimerAlertsApi {
  /** Replace what the system shows with these cards and arm the ring at each `endsAtMs`. An empty list stops the service. */
  sync(cards: readonly TimerCard[], now: number): void
  /** Actions tapped on a card while Recpy was closed, oldest first. Each is returned once. */
  drainActions(): Promise<TimerAction[]>
  /** Subscribe to card taps while Recpy is open. Returns the unsubscribe function. */
  onAction(cb: (action: TimerAction) => void): () => void
  /** Ask for the notification permission (first timer start only, never at launch). Resolves true when granted. */
  ensurePermission(): Promise<boolean>
}
