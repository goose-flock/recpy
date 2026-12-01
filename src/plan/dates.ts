// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Calendar-day helpers on YYYY-MM-DD strings (UTC math, so a timezone change never moves a meal). */

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function toUtc(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export function isValidDay(day: string): boolean {
  if (!DAY_RE.test(day)) return false
  const t = toUtc(day)
  return new Date(t).toISOString().slice(0, 10) === day
}

/** Local calendar day of a Date, as YYYY-MM-DD. */
export function isoDay(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

export function addDays(day: string, n: number): string {
  return new Date(toUtc(day) + n * 86_400_000).toISOString().slice(0, 10)
}

/** 0 = Sunday .. 6 = Saturday. */
export function dayOfWeek(day: string): number {
  return new Date(toUtc(day)).getUTCDay()
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000)
}

/** First day of the week containing `day`. */
export function weekStartOf(day: string, startsOn: 0 | 1 = 1): string {
  const dow = dayOfWeek(day)
  const back = (dow - startsOn + 7) % 7
  return addDays(day, -back)
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}
