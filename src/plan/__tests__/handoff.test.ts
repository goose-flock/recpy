// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { buildNibblMealEvent, buildPantriListEvent, decodeFragment, encodeFragment, MAX_FRAGMENT_BYTES, stableHash, type PantriListEvent } from '../handoff'
import { estimateMacros } from '../macros'
import { projectShoppingList } from '../shopping'
import { macroRecipe, planned } from './helpers'

const projection = () =>
  projectShoppingList([
    { servings: 4, recipe: planned('a', 'Pasta', 4, ['400 g spaghetti', '2 cloves garlic', 'salt']) },
    { servings: 2, recipe: planned('b', 'Salad', 2, ['2 tomatoes', '1 cucumber']) },
  ])

describe('Pantri list event', () => {
  const ev = () => buildPantriListEvent({ planId: 'p1', title: 'Week of 2026-11-09', projection: projection(), recipes: [{ recipeId: 'a', title: 'Pasta', servings: 4 }], issuedAt: 1000 })
  it('has the documented shape', () => {
    const e = ev()
    expect(e).toMatchObject({ v: 1, type: 'recpy.shopping_list', source: 'recpy', sourceRef: 'recpy:plan:p1', unitSystem: 'metric', issuedAt: 1000 })
    expect(e.items.map((i) => i.name)).toEqual(['Cucumber', 'Garlic', 'Tomatoes', 'Spaghetti'])
    expect(e.items[0]).toEqual({ key: 'cucumber|', name: 'Cucumber', quantity: 1, unit: null, display: '1', aisle: 'Produce', recipes: [] })
    expect(e.items[3]).toMatchObject({ key: 'spaghetti|mass', recipes: [0] })
    expect(e.covered).toEqual([{ name: 'Salt', reason: 'staple' }])
  })
  it('has a deterministic id that ignores the send time', () => {
    const a = ev()
    const b = buildPantriListEvent({ planId: 'p1', title: 'other title', projection: projection(), recipes: [{ recipeId: 'a', title: 'Pasta', servings: 4 }], issuedAt: 5 })
    expect(a.id).toBe(b.id)
    expect(a.id).toMatch(/^[0-9a-f]{16}$/)
  })
  it('changes id when the list changes, or the plan changes', () => {
    const other = buildPantriListEvent({ planId: 'p2', title: 'x', projection: projection(), recipes: [], issuedAt: 5 })
    expect(other.id).not.toBe(ev().id)
    const more = projectShoppingList([{ servings: 4, recipe: planned('a', 'Pasta', 4, ['500 g spaghetti']) }])
    expect(buildPantriListEvent({ planId: 'p1', title: 'x', projection: more, recipes: [], issuedAt: 5 }).id).not.toBe(ev().id)
  })
  it('round-trips through a deep-link fragment', () => {
    const e = ev()
    const enc = encodeFragment(e)
    expect(enc.ok).toBe(true)
    if (enc.ok) {
      expect(enc.fragment.startsWith('p=')).toBe(true)
      expect(decodeFragment<PantriListEvent>(`#${enc.fragment}`)).toEqual(e)
    }
  })
  it('refuses to put a huge list in a link', () => {
    const lines = Array.from({ length: 400 }, (_, i) => `${i + 1} g ingredient number ${i} with a long name`)
    const big = buildPantriListEvent({ planId: 'p', title: 'big', projection: projectShoppingList([{ servings: 1, recipe: planned('x', 'X', 1, lines) }]), recipes: [], issuedAt: 1 })
    const enc = encodeFragment(big)
    expect(enc.ok).toBe(false)
    expect(enc.bytes).toBeGreaterThan(MAX_FRAGMENT_BYTES)
  })
  it('handles unicode in names', () => {
    const p = projectShoppingList([{ servings: 1, recipe: planned('x', 'X', 1, ['200 g twaróg']) }])
    const e = buildPantriListEvent({ planId: 'p', title: 'Żurek', projection: p, recipes: [], issuedAt: 1 })
    const enc = encodeFragment(e)
    expect(enc.ok && decodeFragment<PantriListEvent>(enc.fragment)?.title).toBe('Żurek')
  })
  it('rejects bad fragments', () => {
    expect(decodeFragment('nonsense')).toBeNull()
    expect(decodeFragment('p=!!!')).toBeNull()
    expect(decodeFragment('p=aGVsbG8')).toBeNull()
  })
})

describe('Nibbl meal event', () => {
  const rec = macroRecipe('r1', 4, ['400 g rice', '2 tbsp olive oil'])
  const build = (eaten = 1) =>
    buildNibblMealEvent({ sourceRef: 'recpy:cook:c1', title: 'Rice', estimate: estimateMacros(rec, eaten), recipeServings: 4, eatenAt: 5000, meal: 'dinner', issuedAt: 6000 })
  it('has the documented shape', () => {
    const e = build()
    expect(e).toMatchObject({ v: 1, type: 'recpy.meal_cooked', source: 'recpy', sourceRef: 'recpy:cook:c1', recipeId: 'r1', servingsEaten: 1, recipeServings: 4, meal: 'dinner', eatenAt: 5000 })
    expect(e.uncertainty).toMatchObject({ basis: 'ingredients', confidence: 'good' })
    expect(e.suggest).toEqual({ kcal: e.portion.kcal, kcalLow: e.uncertainty.kcalLow, kcalHigh: e.uncertainty.kcalHigh, prefill: true })
  })
  it('does not ask Nibbl to prefill an unreliable estimate', () => {
    const e = buildNibblMealEvent({ sourceRef: 's', title: 't', estimate: estimateMacros(macroRecipe('m', 2, ['1 jar mystery', '1 jar other']), 1), recipeServings: 2, eatenAt: 1, issuedAt: 1 })
    expect(e.suggest.prefill).toBe(false)
    expect(e.uncertainty.confidence).toBe('none')
  })
  it('id depends on source, recipe and portion but not on timestamps', () => {
    expect(build().id).toBe(build().id)
    expect(build(2).id).not.toBe(build(1).id)
  })
  it('fits a deep link', () => {
    expect(encodeFragment(build()).ok).toBe(true)
  })
})

describe('stableHash', () => {
  it('is stable and sensitive', () => {
    expect(stableHash('abc')).toBe(stableHash('abc'))
    expect(stableHash('abc')).not.toBe(stableHash('abd'))
    expect(stableHash('')).toHaveLength(16)
  })
})
