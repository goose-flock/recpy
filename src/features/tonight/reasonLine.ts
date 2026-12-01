// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Tonight's reason line: facts about the dish, in a fixed order, the first ones winning. Never a
 * score, "best match" or any other claim of ranking.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_MS = 86_400_000

export interface ReasonInput {
  /** Names of the Use up items this recipe would use, lower case. */
  usesSoon: readonly string[]
  /** Protein per serving, only when the estimate is good or fair; otherwise null. */
  proteinG: number | null
  /** Total time in minutes, when known. */
  totalMin: number | null
  /** Has at least one ingredient and none from the meat or fish aisle. */
  meatFree: boolean
  servings: number
  householdSize: number
  lastCookedAt: number | null
  cookCount: number
  favorite: boolean
}

/** Parts in order: use up, protein, ready by, meat-free, makes lunch, not cooked since, not cooked yet, favourite. */
export function reasonParts(r: ReasonInput, now: number, max: number): string[] {
  const parts: string[] = []
  const add = (s: string) => {
    if (parts.length < max) parts.push(s)
  }
  if (r.usesSoon.length) add(`uses your ${r.usesSoon.slice(0, 2).join(' and ')}`)
  if (r.proteinG !== null && r.proteinG >= 25) add(`about ${Math.round(r.proteinG)} g protein`)
  if (r.totalMin !== null && r.totalMin > 0) add(`ready by ${readyBy(now, r.totalMin)}`)
  if (r.meatFree) add('meat-free')
  if (r.servings >= r.householdSize + 1) add('makes lunch tomorrow')
  if (r.lastCookedAt !== null && (now - r.lastCookedAt) / DAY_MS >= 42) add(`not cooked since ${MONTHS[new Date(r.lastCookedAt).getMonth()]}`)
  if (r.lastCookedAt === null && r.cookCount === 0) add('not cooked yet')
  if (r.favorite) add('one of your favourites')
  return parts
}

/** "Uses your chicken · about 42 g protein": parts joined, the first capitalised. */
export function reasonLine(r: ReasonInput, now: number, max: number): string {
  const parts = reasonParts(r, now, max)
  if (!parts.length) return ''
  const text = parts.join(' · ')
  return text[0].toUpperCase() + text.slice(1)
}

/** Local clock time `minutes` from `now`, rounded up to the minute: "18:12". */
export function readyBy(now: number, minutes: number): string {
  const end = new Date(Math.ceil((now + minutes * 60_000) / 60_000) * 60_000)
  return `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
}
