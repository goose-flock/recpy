// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The shopping list's rows, sections, counts, share text and the Pantri choice. Pure. */
import { AISLE_ORDER } from '../../lib/foods'
import { formatQuantityPretty } from '../../lib/fractions'
import { unitLabel } from '../../lib/units'
import type { SavedListItem } from '../../data/repo/shopping'
import { lineText } from '../week/shareText'
import { weekdayTitle } from '../week/weekModel'

export interface ListSection {
  aisle: string
  /** What the section is called: the shelf Recpy calls "Pantry" is "Cupboard" here, so it is never read as the app. */
  title: string
  items: SavedListItem[]
}

const TITLE: Record<string, string> = { Pantry: 'Cupboard', 'Meat & Seafood': 'Meat & fish', 'Dairy & Eggs': 'Dairy & eggs' }

/** Sections in store order (Produce first, Other last); items stay in list order inside a section. Empty sections are left out. */
export function sections(items: readonly SavedListItem[]): ListSection[] {
  const known = new Set<string>(AISLE_ORDER)
  const order: string[] = [...AISLE_ORDER]
  const out = new Map<string, SavedListItem[]>()
  for (const it of items) {
    const aisle = known.has(it.aisle) ? it.aisle : 'Other'
    out.set(aisle, [...(out.get(aisle) ?? []), it])
  }
  return order.filter((a) => out.has(a)).map((a) => ({ aisle: a, title: TITLE[a] ?? a, items: out.get(a)! }))
}

/** How many lines are still to buy. */
export const toGet = (items: readonly SavedListItem[]): number => items.filter((i) => !i.checked).length

export const tickedCount = (items: readonly SavedListItem[]): number => items.filter((i) => i.checked).length

/** The amount at the right of a row: figure and unit apart, so the figure can be drawn big. Empty for a line with no amount. */
export function amountParts(it: Pick<SavedListItem, 'quantity' | 'unit'>): { value: string; unit: string } | null {
  if (it.quantity === null) return null
  return { value: formatQuantityPretty(it.quantity), unit: unitLabel(it.unit, it.quantity) }
}

/** The small line under a row's name: "optional" and how it is prepared ("finely chopped"). Empty for a line added by hand. */
export function subline(it: Pick<SavedListItem, 'optional' | 'note' | 'lineKey'>): string {
  const note = it.lineKey.startsWith('manual:') ? '' : (it.note ?? '')
  return [it.optional ? 'optional' : '', note].filter(Boolean).join(' · ')
}

/** "For Sun and Mon", "For 3 dinners". */
export function forDaysText(days: readonly string[]): string {
  if (days.length === 0) return ''
  if (days.length === 1) return `For ${weekdayTitle(days[0])}`
  if (days.length === 2) return `For ${weekdayTitle(days[0])} and ${weekdayTitle(days[1])}`
  return `For ${days.length} dinners`
}

/** The list as plain text for the share sheet: what is still to buy, one line each, in store order. */
export function listText(items: readonly SavedListItem[]): string {
  return sections(items)
    .flatMap((s) => s.items)
    .filter((i) => !i.checked)
    .map((i) => {
      const a = amountParts(i)
      return lineText({ name: i.name, quantity: i.quantity, unit: i.unit, display: a ? `${a.value} ${a.unit}`.trim() : '', optional: i.optional })
    })
    .join('\n')
}

export type HandoffChoice = { kind: 'send'; label: 'Send to Pantri' } | { kind: 'about'; label: 'About Pantri' }

/**
 * What the list offers about Pantri. Installed: the primary action hands the list over (the stock-aware send that leaves
 * out what you already have). Not installed: only the quiet line, which opens Pantri's page, and Recpy's own list stays the whole job.
 */
export function handoffChoice(pantriInstalled: boolean): HandoffChoice {
  return pantriInstalled ? { kind: 'send', label: 'Send to Pantri' } : { kind: 'about', label: 'About Pantri' }
}
