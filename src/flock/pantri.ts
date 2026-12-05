// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Pantri list for a week: a `pantri.add_items` apply event (contract in `@goose/flock-events`). Pure.
 *
 * Stock is not subtracted by Pantri (`subtractStock: false`): Recpy already took its own pantry off the lines,
 * and taking it off twice would leave you short. The `sourceRef` is the plan, so a re-send merges into the
 * lines this plan added before and never adds them twice.
 */
import { buildActionApply, type ActionApplyEvent, type PantriAddItemsInput, type PantriItem, validateActionApply, validatePantriAddItems, PANTRI_MAX_ITEMS, fitsEvent } from '@goose/flock-events'
import { weekDayMonth } from '../features/week/weekModel'
import type { ShoppingLine } from '../plan/shopping'
import { pantriAisle } from './aisles'

export type PantriBuild =
  | { ok: true; event: ActionApplyEvent<PantriAddItemsInput>; skipped: number }
  | { ok: false; reason: 'empty' | 'too-many' | 'too-large'; skipped: number }

const NAME_MAX = 120
const NOTE_MAX = 300
const TITLE_MAX = 120
const REF_MAX = 100

/** "Week of 16 Nov". */
export const weekTitle = (weekStart: string): string => `Week of ${weekDayMonth(weekStart)}`

const cap = (s: string, n: number): string => (s.length > n ? s.slice(0, n) : s)

/** Units Pantri knows (its unit keys, plus Recpy's own ids for them). Anything else is mapped or sent as a count. */
const PANTRI_UNITS = new Set([
  'g', 'kg', 'oz', 'lb', 'ml', 'cl', 'dl', 'l', 'tsp', 'tbsp', 'floz', 'cup', 'pack', 'can', 'bottle', 'jar', 'bag', 'box',
  'bunch', 'head', 'clove', 'loaf', 'slice', 'stick', 'roll', 'sprig', 'pinch', 'dash', 'handful', 'stalk', 'pkg', 'carton',
])
/** Recpy unit to milliliters or grams, for the units Pantri does not have. */
const TO_ML: Record<string, number> = { pint: 473.176, quart: 946.353, gallon: 3785.41 }

const round3 = (n: number): number => Math.round(n * 1000) / 1000

/**
 * Recpy's unit to Pantri's: mg becomes g; pint, quart and gallon become ml; a dozen is 12 pieces. A unit Pantri
 * does not know (drop, knob, cm ...) goes as a plain count, and the original text goes in the note.
 */
export function mapUnit(qty: number | null, unit: string | null): { qty: number | null; unit: string | null; note?: string } {
  if (unit === null || unit === 'piece') return { qty, unit: null }
  if (unit === 'mg') return { qty: qty === null ? null : round3(qty / 1000), unit: 'g' }
  if (unit in TO_ML) return { qty: qty === null ? null : round3(qty * TO_ML[unit]), unit: 'ml' }
  if (unit === 'dozen') return { qty: qty === null ? null : round3(qty * 12), unit: null }
  if (PANTRI_UNITS.has(unit)) return { qty, unit }
  return { qty, unit: null, note: qty === null ? unit : `${round3(qty)} ${unit}` }
}

/** What Pantri needs from a list line: a projected line has all of it, and so does a saved list row once it is turned into one. */
export type PantriLine = Pick<ShoppingLine, 'name' | 'quantity' | 'unit' | 'aisle' | 'shelf' | 'notes' | 'approximate' | 'optional'>

export function buildPantriAddItems(o: { projection: { items: readonly PantriLine[] }; planId: string; weekStart: string; issuedAt: number }): PantriBuild {
  const lines = o.projection.items
  if (lines.length === 0) return { ok: false, reason: 'empty', skipped: 0 }
  if (lines.length > PANTRI_MAX_ITEMS) return { ok: false, reason: 'too-many', skipped: 0 }
  const built: PantriItem[] = lines.map((l) => {
    const m = mapUnit(l.quantity, l.unit)
    const notes = [...l.notes]
    if (m.note) notes.push(m.note)
    if (l.approximate) notes.push('approximate')
    const item: PantriItem = { name: cap(l.name.trim(), NAME_MAX), qty: m.qty, unit: m.unit, aisle: pantriAisle(l.aisle, l.shelf) }
    if (notes.length) item.note = cap(notes.join('; '), NOTE_MAX)
    if (l.optional) item.optional = true
    return item
  })
  // a line Pantri would refuse (quantity 0, empty name) is dropped here, so the rest still goes
  const items = built.filter((it) => validatePantriAddItems({ listId: null, items: [it], subtractStock: false }).ok)
  const skipped = built.length - items.length
  if (items.length === 0) return { ok: false, reason: 'empty', skipped }
  const input: PantriAddItemsInput = {
    listId: null,
    title: cap(weekTitle(o.weekStart), TITLE_MAX),
    sourceRef: cap(`recpy:plan:${o.planId}`, REF_MAX),
    items,
    subtractStock: false,
  }
  const event = buildActionApply({ action: 'pantri.add_items', input, source: 'recpy', issuedAt: o.issuedAt })
  if (!fitsEvent(event)) return { ok: false, reason: 'too-large', skipped }
  const check = validateActionApply(event)
  if (!check.ok) return { ok: false, reason: 'too-large', skipped }
  return { ok: true, event, skipped }
}
