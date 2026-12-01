// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { cookableWith, matchRecipe, type StockItem } from '../match'
import { ingredientsOf } from './helpers'

const recipe = (id: string, lines: string[], servings = 4) => ({ id, title: id, servings, ingredients: ingredientsOf(lines) })
const stock = (name: string, quantity: number | null = null, unit: string | null = null, extra: Partial<StockItem> = {}): StockItem => ({
  itemKey: name.toLowerCase().replace(/s$/, ''), name, quantity, unit, ...extra,
})

describe('matchRecipe', () => {
  const r = recipe('r', ['400 g spaghetti', '2 cloves garlic', '1 onion', 'salt', '1 tbsp olive oil', '50 g parmesan (optional)'])
  it('has everything', () => {
    const m = matchRecipe(r, [stock('spaghetti'), stock('garlic'), stock('onion')])
    expect(m.coverage).toBe(1)
    expect(m.missing).toEqual([])
    expect(m.matches.find((x) => x.ingredient.itemKey === 'salt')?.status).toBe('staple')
  })
  it('reports what is missing and the coverage', () => {
    const m = matchRecipe(r, [stock('spaghetti')])
    expect(m.coverage).toBeCloseTo(1 / 3)
    expect(m.missing.map((i) => i.itemKey)).toEqual(['garlic', 'onion'])
  })
  it('does not count optional ingredients', () => {
    const m = matchRecipe(r, [stock('spaghetti'), stock('garlic'), stock('onion')])
    expect(m.matches.find((x) => x.ingredient.itemKey === 'parmesan')?.status).toBe('missing')
    expect(m.coverage).toBe(1)
  })
  it('is partial when the amount is short', () => {
    const m = matchRecipe(r, [stock('spaghetti', 100, 'g'), stock('garlic'), stock('onion')])
    expect(m.matches[0].status).toBe('partial')
    expect(m.coverage).toBeCloseTo(2 / 3)
  })
  it('compares across units by weight', () => {
    const m = matchRecipe(recipe('x', ['2 cups flour']), [stock('flour', 300, 'g')])
    expect(m.matches[0].status).toBe('have')
    const short = matchRecipe(recipe('x', ['2 cups flour']), [stock('flour', 100, 'g')])
    expect(short.matches[0].status).toBe('partial')
  })
  it('scales the need to the servings asked for', () => {
    const m = matchRecipe(r, [stock('spaghetti', 400, 'g'), stock('garlic'), stock('onion')], { servings: 8 })
    expect(m.matches[0].status).toBe('partial')
  })
  it('maybe: some words match', () => {
    const m = matchRecipe(recipe('x', ['2 chicken thighs']), [stock('chicken breast')])
    expect(m.matches[0].status).toBe('maybe')
    expect(m.coverage).toBe(0)
    expect(m.missing).toEqual([])
  })
  it('ignores expired stock and flags use-soon stock', () => {
    const items = [stock('spaghetti'), stock('garlic', null, null, { expiresOn: '2026-11-01' }), stock('onion', null, null, { expiresOn: '2026-11-08' })]
    const m = matchRecipe(r, items, { today: '2026-11-06' })
    expect(m.missing.map((i) => i.itemKey)).toEqual(['garlic'])
    expect(m.usesSoon.map((s) => s.name)).toEqual(['onion'])
  })
  it('can count staples as missing', () => {
    const m = matchRecipe(recipe('x', ['1 tsp salt']), [], { assumeStaples: false })
    expect(m.matches[0].status).toBe('missing')
  })
  it('a recipe of only staples is fully covered', () => {
    expect(matchRecipe(recipe('x', ['salt', 'water']), []).coverage).toBe(1)
  })
})

describe('cookableWith', () => {
  const recipes = [
    recipe('pasta', ['400 g spaghetti', '2 cloves garlic', '1 onion']),
    recipe('curry', ['1 onion', '2 cloves garlic', '400 g chicken breast', '1 can coconut milk', '2 tbsp curry powder']),
    recipe('salad', ['1 lettuce', '2 tomatoes', '1 cucumber']),
  ]
  it('keeps recipes at 60% coverage and ranks them', () => {
    const out = cookableWith(recipes, [stock('spaghetti'), stock('garlic'), stock('onion'), stock('chicken breast')])
    expect(out.map((o) => [o.recipe.id, o.coverage])).toEqual([['pasta', 1], ['curry', 0.6]])
  })
  it('respects a higher bar', () => {
    const out = cookableWith(recipes, [stock('garlic'), stock('onion'), stock('chicken breast'), stock('coconut milk')], { minCoverage: 0.7 })
    expect(out.map((o) => o.recipe.id)).toEqual(['curry'])
  })
  it('prefers recipes that use up expiring things', () => {
    const items = [stock('spaghetti'), stock('garlic'), stock('onion', null, null, { useSoon: true })]
    const out = cookableWith([recipe('a', ['1 onion', '2 cloves garlic']), recipe('b', ['400 g spaghetti', '2 cloves garlic'])], items)
    expect(out[0].recipe.id).toBe('a')
  })
})
