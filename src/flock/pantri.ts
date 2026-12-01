// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Pantri list for a week: a `pantri.add_items` apply event (contract in `@goose/flock-events`). Pure.
 *
 * Stock is not subtracted by Pantri (`subtractStock: false`): Recpy already took its own pantry off the lines,
 * and taking it off twice would leave you short. The `sourceRef` is the plan, so a re-send merges into the
 * lines this plan added before and never adds them twice.
 */
import { buildActionApply, type ActionApplyEvent, type PantriAddItemsInput, type PantriItem, validateActionApply, PANTRI_MAX_ITEMS, fitsEvent } from '@goose/flock-events'
import { weekDayMonth } from '../features/week/weekModel'
import type { ShoppingProjection } from '../plan/shopping'
import { pantriAisle } from './aisles'

export type PantriBuild =
  | { ok: true; event: ActionApplyEvent<PantriAddItemsInput> }
  | { ok: false; reason: 'empty' | 'too-many' | 'too-large' }

const NAME_MAX = 120
const NOTE_MAX = 300
const TITLE_MAX = 120
const REF_MAX = 100

/** "Week of 16 Nov". */
export const weekTitle = (weekStart: string): string => `Week of ${weekDayMonth(weekStart)}`

const cap = (s: string, n: number): string => (s.length > n ? s.slice(0, n) : s)

export function buildPantriAddItems(o: { projection: ShoppingProjection; planId: string; weekStart: string; issuedAt: number }): PantriBuild {
  const lines = o.projection.items
  if (lines.length === 0) return { ok: false, reason: 'empty' }
  if (lines.length > PANTRI_MAX_ITEMS) return { ok: false, reason: 'too-many' }
  const items: PantriItem[] = lines.map((l) => {
    const notes = [...l.notes]
    if (l.approximate) notes.push('approximate')
    const item: PantriItem = { name: cap(l.name, NAME_MAX), qty: l.quantity, unit: l.unit, aisle: pantriAisle(l.aisle, l.shelf) }
    if (notes.length) item.note = cap(notes.join('; '), NOTE_MAX)
    if (l.optional) item.optional = true
    return item
  })
  const input: PantriAddItemsInput = {
    listId: null,
    title: cap(weekTitle(o.weekStart), TITLE_MAX),
    sourceRef: cap(`recpy:plan:${o.planId}`, REF_MAX),
    items,
    subtractStock: false,
  }
  const event = buildActionApply({ action: 'pantri.add_items', input, source: 'recpy', issuedAt: o.issuedAt })
  if (!fitsEvent(event)) return { ok: false, reason: 'too-large' }
  const check = validateActionApply(event)
  if (!check.ok) return { ok: false, reason: 'too-large' }
  return { ok: true, event }
}
