// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Use up: the stopgap that tells Tonight what to cook soon. A visible 2-day life, nothing more;
 * it goes once Recpy can read Pantri's stock. Recpy does not grow a second pantry.
 */
import type { Repos } from '../../data/repo'
import type { PantryItem } from '../../data/types'
import { addDays, dayOfWeek } from '../../plan/dates'

export const USE_UP_DAYS = 2
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export interface UseUpChip {
  id: string
  /** The item as stored, kept so Undo can put it back. */
  item: PantryItem
  /** "chicken · till Sun" */
  label: string
}

/** "chicken, half a cabbage" -> ["chicken", "half a cabbage"]; empty parts are dropped. */
export function parseUseUpLine(text: string): string[] {
  return text.split(/[,\n;]/).map((s) => s.trim()).filter(Boolean)
}

export function expiryOf(today: string): string {
  return addDays(today, USE_UP_DAYS)
}

/** "chicken · till Sun", "chicken · till today" on the last day; just the name without a date. */
export function chipLabel(name: string, expiresOn: string | null, today: string): string {
  if (!expiresOn) return name
  return `${name} · ${expiresOn === today ? 'till today' : `till ${WEEKDAYS[dayOfWeek(expiresOn)]}`}`
}

/** The chips to show: use-soon items that have not expired. */
export function chipsOf(items: readonly PantryItem[], today: string): UseUpChip[] {
  return items
    .filter((i) => i.useSoon && !(i.expiresOn && i.expiresOn < today))
    .map((item) => ({ id: item.id, item, label: chipLabel(item.name, item.expiresOn, today) }))
}

/** Add each comma part as a use-up item that ends in two days. Returns what was added. */
export async function addUseUp(repos: Repos, text: string, today: string): Promise<PantryItem[]> {
  const added: PantryItem[] = []
  for (const part of parseUseUpLine(text)) {
    const item = await repos.pantry.addFromLine(part, { location: 'fridge', useSoon: true, expiresOn: expiryOf(today) })
    if (item) added.push(item)
  }
  return added
}

/** Undo for a removed chip: the item comes back as it was (a new row). */
export async function restoreUseUp(repos: Repos, item: PantryItem): Promise<PantryItem> {
  return repos.pantry.add({
    name: item.name, quantity: item.quantity, unit: item.unit, location: item.location, expiresOn: item.expiresOn, useSoon: item.useSoon, note: item.note,
  })
}
