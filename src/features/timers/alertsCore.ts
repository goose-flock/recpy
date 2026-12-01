// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The pure part of the timer alerts: which cards the system shows for the open cook session, and
 * what a card action means for the database. No native code, no React, no database; `service.ts` and `resume.ts` do the
 * reading and writing around it.
 */
import type { CookTimer, RecipeStep } from '../../data/types'
import { effectiveStatus, remainingSec } from '../../cook/timers'
import { capLabel } from '../cook/cookModel'
import { lowerFirst, shortStep } from '../cook/shortStep'
import type { TimerAction, TimerCard } from './timerTypes'

/** −1 min is ignored when this little is left or less (seconds). */
export const MINUS_FLOOR_SEC = 60

export interface CardInput {
  recipeId: string
  recipeTitle: string
  steps: ReadonlyArray<Pick<RecipeStep, 'position' | 'instruction'>>
  /** The session's timers as stored (any status). */
  timers: readonly CookTimer[]
  now: number
  /** Done timers the user has seen (opened Recpy, dismissed, or finished early): no card, no ring. */
  acknowledged?: ReadonlySet<string>
}

/** The card line "Step 4 of 7 · then stir in the spinach" and the "then" text. */
export function cardLines(step: number | null, steps: CardInput['steps']): { line: string; then: string } {
  if (step === null || !steps.length) return { line: 'Timer', then: '' }
  const next = steps[step + 1]
  const then = next ? shortStep(next.instruction) : 'Finish'
  const pos = `Step ${step + 1} of ${steps.length}`
  return { line: `${pos} · then ${next ? lowerFirst(then) : 'finish'}`, then }
}

/**
 * The cards to hand to the system at `now`: one per running or paused timer of the session, plus the done ones nobody
 * has seen yet (they are what rings). Cancelled timers have no card. Oldest timer first.
 */
export function buildCards(i: CardInput): TimerCard[] {
  const out: TimerCard[] = []
  const ack = i.acknowledged ?? new Set<string>()
  const timers = [...i.timers].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))
  for (const t of timers) {
    if (t.status === 'cancelled') continue
    const status = effectiveStatus(t, i.now)
    if (status === 'cancelled') continue
    if (status === 'done' && ack.has(t.id)) continue
    const { line, then } = cardLines(t.stepPosition, i.steps)
    out.push({
      timerId: t.id, recipeId: i.recipeId, recipeTitle: i.recipeTitle, label: capLabel(t.label), line, then,
      status: status === 'running' ? 'running' : status === 'paused' ? 'paused' : 'done',
      endsAtMs: status === 'running' || status === 'done' ? t.endsAt : null,
      remainingSec: status === 'done' ? 0 : remainingSec(t, i.now),
      durationSec: t.durationSec,
    })
  }
  return out
}

/** What a card action means, as the repository call to make (`null`-free: an ignored action says so). */
export type ActionCall =
  | { call: 'extend'; timerId: string; addSec: number; at: number }
  | { call: 'finishEarly'; timerId: string; at: number }
  | { call: 'acknowledge'; timerId: string }
  | { call: 'ignore'; timerId: string }

export function applyAction(timer: CookTimer | null, action: TimerAction): ActionCall {
  const id = action.timerId
  if (!timer || timer.status === 'cancelled') return { call: 'ignore', timerId: id }
  const status = effectiveStatus(timer, action.at)
  if (action.kind === 'plus1') return { call: 'extend', timerId: id, addSec: 60, at: action.at }
  if (action.kind === 'minus1') {
    if (status === 'done') return { call: 'ignore', timerId: id }
    return remainingSec(timer, action.at) > MINUS_FLOOR_SEC ? { call: 'extend', timerId: id, addSec: -60, at: action.at } : { call: 'ignore', timerId: id }
  }
  // done: a timer that already ran out is only dismissed; a running or paused one is finished early
  return status === 'done' ? { call: 'acknowledge', timerId: id } : { call: 'finishEarly', timerId: id, at: action.at }
}

/**
 * Queue actions can arrive in any order and more than once per timer; apply them oldest first so +1, +1, DONE reads as
 * the user pressed it.
 */
export function orderActions(actions: readonly TimerAction[]): TimerAction[] {
  return [...actions].sort((a, b) => a.at - b.at)
}
