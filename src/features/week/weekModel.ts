// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The Week sheet's strip, rows and slab text. Pure. */
import type { MealPlan, PlanEntry } from '../../data/types'
import { addDays, dayOfWeek, weekDays } from '../../plan/dates'

const WEEKDAY_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const WEEKDAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const WEEKDAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const WEEKDAY_TITLE = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export type StripState = 'done' | 'now' | 'planned' | 'none'

export interface StripDay {
  day: string
  /** M, T, W ... */
  label: string
  /** The date number under the egg. */
  sub: string
  state: StripState
  /** Today's letter in full ink. */
  strong: boolean
}

/**
 * What the week shows when the library has no recipes: the hint, and the rows too whenever the week has an entry,
 * so a leftover entry (cooked history, an "out" dinner) can still be opened and cleared.
 */
export function noRecipesView(recipeCount: number | null, rows: WeekRow[]): { hint: boolean; rows: boolean } {
  if (recipeCount !== 0) return { hint: false, rows: true }
  return { hint: true, rows: rows.some((r) => r.kind !== 'empty') }
}

export interface WeekRow {
  key: string
  day: string
  /** TUE */
  weekday: string
  kind: 'entry' | 'empty'
  egg: StripState
  /** The dinner's title; "Add a dinner" for an empty day. */
  title: string
  /** "20 min", "Tonight", "Planned", "Out"; empty for an empty day. */
  right: string
  past: boolean
  today: boolean
  entryId: string | null
  recipeId: string | null
  /** An "Eating out" entry. */
  out: boolean
  /** "2 servings": the household amount a planned dinner (and the shared list) uses, which can differ from the recipe's own. Empty when cooked, eating out or an empty day. */
  servingsLine: string
}

export interface WeekModelInput {
  weekStart: string
  today: string
  plan: MealPlan | null
  /** Recipe titles by id. */
  titles: Readonly<Record<string, string>>
  /** Minutes a cooked dinner took, by entry id (from its cook session). */
  cookedMinutes?: Readonly<Record<string, number>>
}

export interface WeekModel {
  /** `WEEK · 16–22 NOV` */
  header: string
  strip: StripDay[]
  rows: WeekRow[]
  /** Days from today on with no dinner (the "Fill the empty days" targets). */
  emptyDays: string[]
  /** Today and later days with a planned dinner that has a recipe (the shopping slab). */
  shopDays: string[]
}

/** A dinner that counts: planned or cooked, not skipped. */
const live = (e: PlanEntry): boolean => e.slot === 'dinner' && e.status !== 'skipped' && (e.recipeId !== null || !!e.title)

export const isEatingOut = (e: PlanEntry): boolean => e.recipeId === null && (e.title ?? '').trim().toLowerCase() === 'out'

export function weekHeader(weekStart: string): string {
  const days = weekDays(weekStart)
  const [a, b] = [days[0], days[6]]
  const [, ma, da] = a.split('-').map(Number)
  const [, mb, db] = b.split('-').map(Number)
  return ma === mb ? `WEEK · ${da}–${db} ${MONTH_SHORT[mb - 1]}` : `WEEK · ${da} ${MONTH_SHORT[ma - 1]}–${db} ${MONTH_SHORT[mb - 1]}`
}

export const weekdayName = (day: string): string => WEEKDAY_NAME[dayOfWeek(day)]
export const weekdayTitle = (day: string): string => WEEKDAY_TITLE[dayOfWeek(day)]

export function weekModel(input: WeekModelInput): WeekModel {
  const { weekStart, today, plan } = input
  const days = weekDays(weekStart)
  const byDay = new Map<string, PlanEntry>()
  for (const e of plan?.entries ?? []) if (live(e)) byDay.set(e.day, e)
  const mins = input.cookedMinutes ?? {}

  const stateOf = (day: string, e: PlanEntry | undefined): StripState => {
    if (!e) return 'none'
    if (e.status === 'cooked') return 'done'
    return day === today ? 'now' : 'planned'
  }

  const strip: StripDay[] = days.map((day) => ({
    day,
    label: WEEKDAY_LETTER[dayOfWeek(day)],
    sub: String(Number(day.slice(8))),
    state: stateOf(day, byDay.get(day)),
    strong: day === today,
  }))

  const rows: WeekRow[] = []
  const emptyDays: string[] = []
  for (const day of days) {
    const e = byDay.get(day)
    const weekday = WEEKDAY_SHORT[dayOfWeek(day)]
    if (e) {
      const out = isEatingOut(e)
      const title = out ? 'Out' : e.recipeId ? (input.titles[e.recipeId] ?? e.title ?? 'Recipe') : (e.title ?? 'Dinner')
      const cooked = e.status === 'cooked'
      const right = out ? 'Out' : cooked ? (mins[e.id] ? `${mins[e.id]} min` : 'Cooked') : day === today ? 'Tonight' : 'Planned'
      rows.push({ key: e.id, day, weekday, kind: 'entry', egg: stateOf(day, e), title, right, past: day < today, today: day === today, entryId: e.id, recipeId: e.recipeId, out, servingsLine: out || cooked || !e.recipeId ? '' : `${e.servings} ${e.servings === 1 ? 'serving' : 'servings'}` })
    } else if (day >= today) {
      emptyDays.push(day)
      rows.push({ key: `empty:${day}`, day, weekday, kind: 'empty', egg: 'none', title: 'Add a dinner', right: '', past: false, today: day === today, entryId: null, recipeId: null, out: false, servingsLine: '' })
    }
  }

  const shopDays = days.filter((d) => {
    const e = byDay.get(d)
    return d >= today && !!e && e.status === 'planned' && e.recipeId !== null
  })
  return { header: weekHeader(weekStart), strip, rows, emptyDays, shopDays }
}

/** The slab result: "8 ingredients for Sat", "5 ingredients for Sat and Sun", "12 ingredients for 3 dinners". */
export function shopSlabText(shopDays: readonly string[], lineCount: number): string {
  const what = shopDays.length === 1 ? `for ${weekdayTitle(shopDays[0])}` : shopDays.length === 2 ? `for ${weekdayTitle(shopDays[0])} and ${weekdayTitle(shopDays[1])}` : `for ${shopDays.length} dinners`
  if (lineCount === 0) return `Nothing to buy ${what}`
  return `${lineCount} ${lineCount === 1 ? 'ingredient' : 'ingredients'} ${what}`
}

/** The title of the week's share, "Recpy · week of 16 Nov". */
export function shareTitle(weekStart: string): string {
  return `Recpy · week of ${weekDayMonth(weekStart)}`
}

/** "16 Nov": the week's first day, short. */
export function weekDayMonth(weekStart: string): string {
  const [, m, d] = weekStart.split('-').map(Number)
  const month = MONTH_SHORT[m - 1][0] + MONTH_SHORT[m - 1].slice(1).toLowerCase()
  return `${d} ${month}`
}

/** The next and the previous week's start. */
export const nextWeek = (weekStart: string): string => addDays(weekStart, 7)
export const previousWeek = (weekStart: string): string => addDays(weekStart, -7)

/** Days of this week that are before `today`, which "Fill the empty days" must leave alone. */
export const daysBefore = (weekStart: string, today: string): string[] => weekDays(weekStart).filter((d) => d < today)
