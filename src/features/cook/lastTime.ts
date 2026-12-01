// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * "Last time": what the user's last finished cook of this recipe tells the next one. Built from
 * the last finished session and its timers; nothing here touches the database.
 */
import type { CookSession, CookTimer, RecipeStep } from '../../data/types'
import { stepNames } from '../shared/stepIngredients'
import { capLabel, netSubstitutions } from './cookModel'
import { lowerFirst } from './shortStep'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A timer that ran this much longer or shorter than the step says is worth mentioning (seconds). */
export const TIMER_DIFF_SEC = 60

export interface TimerDiff {
  stepPosition: number
  /** "Simmer" */
  label: string
  /** What the recipe says, seconds. */
  plannedSec: number
  /** What it really ran, seconds. */
  actualSec: number
  /** "Simmer took 25 min, not 15." */
  sentence: string
  /** "Took 25 min, not 15." */
  short: string
}

export interface LastTime {
  /** "14 Oct" */
  dateLabel: string
  diffs: TimerDiff[]
  /** The session's note, trimmed; null when empty. */
  note: string | null
  /** The one body line: the sentences, then the note. */
  body: string
  /** Servings last time. */
  servings: number
  substitutions: Array<{ original: string; replacement: string }>
}

function durationText(sec: number): string {
  const m = Math.round(sec / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}

/** "25 min, not 15" for whole minutes under an hour, else both with their units. */
function tookText(actual: number, planned: number): string {
  const a = Math.round(actual / 60)
  const p = Math.round(planned / 60)
  if (a < 60 && p < 60) return `${a} min, not ${p}`
  return `${durationText(actual)}, not ${durationText(planned)}`
}

export function dayMonth(at: number): string {
  const d = new Date(at)
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** Pair each finished timer with the step's detected timer of the same label (in order) and keep the real differences. */
export function timerDiffs(steps: readonly Pick<RecipeStep, 'position' | 'timers'>[], timers: readonly CookTimer[]): TimerDiff[] {
  const out: TimerDiff[] = []
  const done = timers.filter((t) => t.status === 'done' && t.stepPosition !== null)
  const taken = new Set<string>()
  for (const step of steps) {
    for (const d of step.timers) {
      const t = done.find((x) => !taken.has(x.id) && x.stepPosition === step.position && x.label.trim().toLowerCase() === d.label.trim().toLowerCase())
      if (!t) continue
      taken.add(t.id)
      const actual = t.durationSec
      if (Math.abs(actual - d.seconds) < TIMER_DIFF_SEC) continue
      const label = capLabel(d.label)
      const took = tookText(actual, d.seconds)
      out.push({ stepPosition: step.position, label, plannedSec: d.seconds, actualSec: actual, sentence: `${label} took ${took}.`, short: `Took ${took}.` })
    }
  }
  return out
}

/** `null` when there is no finished session. `last` is the most recent one (`cook.history(recipeId, 1)[0]`). */
export function lastTime(last: CookSession | null | undefined, timers: readonly CookTimer[], recipe: { steps: ReadonlyArray<Pick<RecipeStep, 'position' | 'timers'>> }): LastTime | null {
  if (!last || last.phase !== 'finished') return null
  const diffs = timerDiffs(recipe.steps, timers)
  const note = last.notes?.trim() || null
  const body = [...diffs.map((d) => d.sentence), ...(note ? [note] : [])].join(' ')
  return {
    dateLabel: dayMonth(last.completedAt ?? last.startedAt), diffs, note, body, servings: last.servings,
    substitutions: netSubstitutions(last.substitutions),
  }
}

/** The "Took 25 min, not 15." line under a step's timer row, if last time differed. */
export function stepTimerNote(lt: LastTime | null, stepPosition: number, rawLabel: string): string | null {
  const key = capLabel(rawLabel)
  return lt?.diffs.find((d) => d.stepPosition === stepPosition && d.label === key)?.short ?? null
}

const CLAUSE_MAX = 40

/**
 * The clause of last time's note that names this ingredient, "less fish sauce", at most 40 characters; null when the
 * note does not mention it.
 */
export function ingredientNote(note: string | null | undefined, ing: { item: string; itemKey: string }): string | null {
  if (!note) return null
  for (const raw of note.split(/[.;!\n]+|,\s*/)) {
    const clause = raw.trim()
    if (!clause || !stepNames(clause, ing)) continue
    let out = lowerFirst(clause)
    if (out.length > CLAUSE_MAX) out = out.slice(0, CLAUSE_MAX).replace(/\s+\S*$/, '').trim() || out.slice(0, CLAUSE_MAX)
    return out
  }
  return null
}
