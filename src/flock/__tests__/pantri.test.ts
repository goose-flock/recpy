// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { validateActionApply } from '@goose/flock-events'
import { projectShoppingList } from '../../plan/shopping'
import { planned } from '../../plan/__tests__/helpers'
import { buildPantriAddItems, mapUnit, weekTitle } from '../pantri'

const proj = (lines = ['400 g spaghetti', '2 cloves garlic', 'salt', '2 tomatoes', '1 cucumber']) =>
  projectShoppingList([{ servings: 4, recipe: planned('a', 'Pasta', 4, lines) }])
const build = (projection = proj(), o: { planId?: string; issuedAt?: number } = {}) =>
  buildPantriAddItems({ projection, planId: o.planId ?? 'p1', weekStart: '2026-11-16', issuedAt: o.issuedAt ?? 1000 })

describe('buildPantriAddItems', () => {
  it('builds an event the kit accepts', () => {
    const r = build()
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(validateActionApply(r.event, 'pantri.add_items').ok).toBe(true)
    expect(r.event.input).toMatchObject({ listId: null, title: 'Week of 16 Nov', sourceRef: 'recpy:plan:p1', subtractStock: false })
    expect(r.event.input.items.find((i) => i.name === 'Cucumber')).toMatchObject({ qty: 1, unit: null, aisle: 'produce' })
    expect(r.event.input.items.find((i) => i.name === 'Spaghetti')).toMatchObject({ qty: 400, unit: 'g' })
  })
  it('maps units Pantri does not know', () => {
    expect(mapUnit(500, 'mg')).toEqual({ qty: 0.5, unit: 'g' })
    expect(mapUnit(2, 'pint')).toEqual({ qty: 946.352, unit: 'ml' })
    expect(mapUnit(1, 'quart')).toEqual({ qty: 946.353, unit: 'ml' })
    expect(mapUnit(1, 'gallon')).toEqual({ qty: 3785.41, unit: 'ml' })
    expect(mapUnit(2, 'dozen')).toEqual({ qty: 24, unit: null })
    expect(mapUnit(3, 'knob')).toEqual({ qty: 3, unit: null, note: '3 knob' })
    expect(mapUnit(5, 'cm')).toEqual({ qty: 5, unit: null, note: '5 cm' })
    expect(mapUnit(400, 'g')).toEqual({ qty: 400, unit: 'g' })
  })
  it('drops a line Pantri would refuse and counts it', () => {
    const p = proj(['400 g spaghetti', '2 tomatoes'])
    // the projection is in aisle order, so pick the line by name, not by position
    const i = p.items.findIndex((x) => x.name === 'Tomatoes')
    p.items[i] = { ...p.items[i], quantity: 0 }
    const r = build(p)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.skipped).toBe(1)
    expect(r.event.input.items.map((i) => i.name)).toEqual(['Spaghetti'])
  })
  it('titles the week', () => {
    expect(weekTitle('2026-11-02')).toBe('Week of 2 Nov')
  })
  it('gives one id for the same projection at two send times', () => {
    const a = build(proj(), { issuedAt: 1 })
    const b = build(proj(), { issuedAt: 99999 })
    expect(a.ok && b.ok && a.event.id === b.event.id).toBe(true)
  })
  it('gives a new id when the projection or the plan changes', () => {
    const a = build()
    const b = build(proj(['500 g spaghetti']))
    const c = build(proj(), { planId: 'p2' })
    if (!a.ok || !b.ok || !c.ok) throw new Error('build failed')
    expect(b.event.id).not.toBe(a.event.id)
    expect(c.event.id).not.toBe(a.event.id)
  })
  it('says empty for no lines', () => {
    expect(build(proj([]))).toEqual({ ok: false, reason: 'empty', skipped: 0 })
  })
  it('says too-many over 200 lines', () => {
    const lines = Array.from({ length: 201 }, (_, i) => `${i + 1} g ingredient${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}x`)
    const p = proj(lines)
    expect(p.items.length).toBeGreaterThan(200)
    expect(build(p)).toEqual({ ok: false, reason: 'too-many', skipped: 0 })
  })
  it('maps optional and approximate, and caps notes', () => {
    const p = proj(['1 cucumber'])
    p.items[0] = { ...p.items[0], optional: true, approximate: true, notes: ['x'.repeat(400)] }
    const r = build(p)
    if (!r.ok) throw new Error('build failed')
    const it = r.event.input.items[0]
    expect(it.optional).toBe(true)
    expect(it.note?.length).toBe(300)
    const q = proj(['1 cucumber'])
    q.items[0] = { ...q.items[0], approximate: true, notes: ['ripe'] }
    const r2 = build(q)
    expect(r2.ok && r2.event.input.items[0].note).toBe('ripe; approximate')
    expect(r2.ok && r2.event.input.items[0].optional).toBeUndefined()
  })
  it('caps the name at 120 characters', () => {
    const p = proj(['1 cucumber'])
    p.items[0] = { ...p.items[0], name: 'n'.repeat(200) }
    const r = build(p)
    expect(r.ok && r.event.input.items[0].name.length).toBe(120)
  })
})
