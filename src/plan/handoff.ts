// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Flock events leaving Recpy. The wire contract is documented in docs/flock-events.md;
 * these builders are the only place that shape is made. Pure.
 *
 * Both events are versioned (v: 1), carry a deterministic id (the same content makes
 * the same id, so a receiver can ignore a re-send) and stay under 8 KB when they
 * travel in a deep-link fragment (the cap the earlier handoff used).
 */
import type { MacroEstimate } from './macros'
import type { ShoppingProjection } from './shopping'

export const MAX_FRAGMENT_BYTES = 8192

/** Two FNV-1a passes with different seeds: 16 hex chars, not a security hash. */
export function stableHash(text: string): string {
  const pass = (seed: number): string => {
    let h = seed >>> 0
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i)
      h = Math.imul(h, 0x01000193) >>> 0
    }
    return h.toString(16).padStart(8, '0')
  }
  return pass(0x811c9dc5) + pass(0x9747b28c)
}

export interface PantriListItem {
  /** Stable line id: itemKey|unit. Pantri keeps the tick state of a line with the same key. */
  key: string
  name: string
  quantity: number | null
  unit: string | null
  /** Ready to show: "500 g", "2 cans", "1 1/2 cups". */
  display: string
  aisle: string
  /** Absent when the aisle has no finer shelf. */
  shelf?: string
  /** Absent when false. */
  optional?: true
  /** Absent when false. True when different units were merged through density or piece weights. */
  approximate?: true
  note?: string
  /** Indexes into the event's `recipes`, to keep the payload small. */
  recipes: number[]
}

export interface PantriListEvent {
  v: 1
  type: 'recpy.shopping_list'
  source: 'recpy'
  /** Deterministic over (planId, items). */
  id: string
  issuedAt: number
  /** Replace-by-source: Pantri keeps one list per sourceRef and updates it on re-send. */
  sourceRef: string
  title: string
  unitSystem: 'metric' | 'us'
  recipes: Array<{ recipeId: string; title: string; servings: number }>
  items: PantriListItem[]
  /** Things we left off because the pantry or the staples rule covers them (informational). */
  covered: Array<{ name: string; reason: string }>
}

export interface PantriListInput {
  planId: string
  title: string
  projection: ShoppingProjection
  /** The meals behind the list, for the "from these recipes" footer. */
  recipes: Array<{ recipeId: string; title: string; servings: number }>
  issuedAt: number
}

export function buildPantriListEvent(input: PantriListInput): PantriListEvent {
  const { projection: p } = input
  const index = new Map(input.recipes.map((r, i) => [r.recipeId, i]))
  const items: PantriListItem[] = p.items.map((i) => {
    const it: PantriListItem = {
      key: i.lineKey, name: i.name, quantity: i.quantity, unit: i.unit, display: i.display, aisle: i.aisle,
      recipes: i.recipes.map((r) => index.get(r.recipeId)).filter((x): x is number => x !== undefined),
    }
    if (i.shelf) it.shelf = i.shelf
    if (i.optional) it.optional = true
    if (i.approximate) it.approximate = true
    if (i.notes.length) it.note = i.notes.join('; ')
    return it
  })
  const body = { sourceRef: `recpy:plan:${input.planId}`, items }
  return {
    v: 1, type: 'recpy.shopping_list', source: 'recpy', id: stableHash(JSON.stringify(body)), issuedAt: input.issuedAt,
    sourceRef: body.sourceRef, title: input.title, unitSystem: p.unitSystem, recipes: input.recipes, items,
    covered: p.covered.map((c) => ({ name: c.name, reason: c.reason })),
  }
}

export interface NibblMealEvent {
  v: 1
  type: 'recpy.meal_cooked'
  source: 'recpy'
  id: string
  issuedAt: number
  /** The cook session (or plan entry) this came from; Nibbl dedupes on it. */
  sourceRef: string
  recipeId: string
  title: string
  /** Epoch ms the meal was eaten. */
  eatenAt: number
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  servingsEaten: number
  recipeServings: number
  perServing: MacroEstimate['perServing']
  portion: MacroEstimate['portion']
  uncertainty: MacroEstimate['uncertainty']
  /** Convenience for a receiver that wants one range: what to display and log. */
  suggest: { kcal: number; kcalLow: number; kcalHigh: number; prefill: boolean }
}

export interface NibblMealInput {
  sourceRef: string
  title: string
  estimate: MacroEstimate
  recipeServings: number
  eatenAt: number
  meal?: NibblMealEvent['meal']
  issuedAt: number
}

export function buildNibblMealEvent(input: NibblMealInput): NibblMealEvent {
  const e = input.estimate
  const body = { sourceRef: input.sourceRef, recipeId: e.recipeId, servingsEaten: e.servingsEaten, portion: e.portion }
  return {
    v: 1, type: 'recpy.meal_cooked', source: 'recpy', id: stableHash(JSON.stringify(body)), issuedAt: input.issuedAt, sourceRef: input.sourceRef,
    recipeId: e.recipeId, title: input.title, eatenAt: input.eatenAt, meal: input.meal ?? 'dinner', servingsEaten: e.servingsEaten,
    recipeServings: input.recipeServings, perServing: e.perServing, portion: e.portion, uncertainty: e.uncertainty,
    suggest: { kcal: e.portion.kcal, kcalLow: e.uncertainty.kcalLow, kcalHigh: e.uncertainty.kcalHigh, prefill: e.uncertainty.confidence !== 'none' },
  }
}

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export type EncodedHandoff = { ok: true; fragment: string; bytes: number } | { ok: false; reason: 'too-large'; bytes: number }

/** `#p=<base64url(JSON)>` for a deep link. Too-large events must travel as a shared file instead. */
export function encodeFragment(event: PantriListEvent | NibblMealEvent): EncodedHandoff {
  const json = new TextEncoder().encode(JSON.stringify(event))
  if (json.length > MAX_FRAGMENT_BYTES) return { ok: false, reason: 'too-large', bytes: json.length }
  return { ok: true, fragment: `p=${toBase64Url(json)}`, bytes: json.length }
}

export function decodeFragment<T>(fragment: string): T | null {
  const m = /^#?p=([A-Za-z0-9_-]+)$/.exec(fragment)
  if (!m) return null
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as T
  } catch {
    return null
  }
}
