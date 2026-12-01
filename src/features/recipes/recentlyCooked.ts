// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The Recipes tab's RECENTLY COOKED rows. Pure. */
import type { RecipeSummary } from '../../data/types'
import { isoDay, daysBetween } from '../../plan/dates'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Tue" within the last 6 days (today included), else "12 Nov" (with the year when it is not this year). */
export function dayLabel(at: number, now: number): string {
  const d = new Date(at)
  const n = new Date(now)
  const ago = daysBetween(isoDay(d), isoDay(n))
  if (ago >= 0 && ago <= 6) return WEEKDAYS[d.getDay()]
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  return d.getFullYear() === n.getFullYear() ? base : `${base} ${d.getFullYear()}`
}

export interface RecentRow {
  recipe: RecipeSummary
  at: number
  label: string
}

/** The most recently cooked recipes, newest first. Never-cooked recipes are left out. */
export function recentlyCooked(recipes: readonly RecipeSummary[], now: number, limit = 3): RecentRow[] {
  return recipes
    .filter((r): r is RecipeSummary & { lastCookedAt: number } => r.lastCookedAt !== null && r.lastCookedAt !== undefined)
    .sort((a, b) => b.lastCookedAt - a.lastCookedAt || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map((r) => ({ recipe: r, at: r.lastCookedAt, label: dayLabel(r.lastCookedAt, now) }))
}

/** The letter column of the A–Z list: the first letter of a title, `#` for a digit or a symbol. Case-insensitive. */
export function letterOf(title: string): string {
  const c = title.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').charAt(0).toUpperCase()
  return /[A-Z]/.test(c) ? c : '#'
}

export interface IndexedRow<T> {
  item: T
  /** Shown on the first title of each letter, else ''. */
  index: string
}

/**
 * Rows for the A–Z list in the order given (the repository sorts by title, case-insensitive; `#` titles first is
 * ensured here for a page that mixes them). The letter shows once per letter, continuing across pages through `prevLetter`.
 */
export function withLetters<T extends { title: string }>(items: readonly T[], prevLetter: string | null = null): Array<IndexedRow<T>> {
  let last = prevLetter
  return items.map((item) => {
    const l = letterOf(item.title)
    const show = l !== last
    last = l
    return { item, index: show ? l : '' }
  })
}

/** Minutes for the right-hand figure of a row, or null when the recipe has no time. */
export function minutesLabel(r: Pick<RecipeSummary, 'totalSec' | 'prepSec' | 'cookSec'>): string | null {
  const sec = r.totalSec ?? ((r.prepSec ?? 0) + (r.cookSec ?? 0) || null)
  return sec ? String(Math.max(1, Math.round(sec / 60))) : null
}
