// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { projectShoppingList, displayAmount, type PlannedMeal } from '../shopping'
import { planned } from './helpers'

const meal = (r: ReturnType<typeof planned>, servings = r.servings): PlannedMeal => ({ recipe: r, servings })
const find = (p: ReturnType<typeof projectShoppingList>, key: string) => p.items.filter((i) => i.itemKey === key)

describe('merging', () => {
  it('adds the same item and unit across recipes', () => {
    const a = planned('a', 'A', 2, ['200 g spaghetti', '2 cloves garlic'])
    const b = planned('b', 'B', 2, ['300 g spaghetti', '4 cloves garlic'])
    const p = projectShoppingList([meal(a), meal(b)])
    expect(find(p, 'spaghetti')[0]).toMatchObject({ quantity: 500, unit: 'g', display: '500 g' })
    expect(find(p, 'garlic')[0]).toMatchObject({ quantity: 1, unit: 'head', display: '1 head' })
  })
  it('adds units of one dimension: 1 kg + 500 g, 1 cup + 250 ml', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 1, ['1 kg potatoes', '1 cup milk'])), meal(planned('b', 'B', 1, ['500 g potatoes', '250 ml milk']))])
    expect(find(p, 'potato')[0]).toMatchObject({ quantity: 1.5, unit: 'kg', display: '1½ kg' })
    expect(find(p, 'milk')[0]).toMatchObject({ unit: 'ml' })
    expect(find(p, 'milk')[0].quantity).toBe(490)
  })
  it('merges names that mean the same thing', () => {
    const p = projectShoppingList([
      meal(planned('a', 'A', 1, ['2 green onions', '1 lb. chicken breasts'])),
      meal(planned('b', 'B', 1, ['3 scallions', '500 g boneless skinless chicken breast'])),
    ])
    expect(find(p, 'scallion')).toHaveLength(1)
    expect(find(p, 'scallion')[0].quantity).toBe(5)
    expect(find(p, 'chicken breast')).toHaveLength(1)
    expect(find(p, 'chicken breast')[0].recipes.map((r) => r.recipeId)).toEqual(['a', 'b'])
  })
  it('bridges counts and mass for foods with a piece weight', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 1, ['2 onions'])), meal(planned('b', 'B', 1, ['300 g onion']))])
    const onion = find(p, 'onion')
    expect(onion).toHaveLength(1)
    expect(onion[0].approximate).toBe(true)
    expect(onion[0].quantity).toBe(4)
    expect(onion[0].unit).toBeNull()
  })
  it('bridges volume and mass through density', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 1, ['2 cups flour'])), meal(planned('b', 'B', 1, ['250 g flour']))])
    const flour = find(p, 'flour')
    expect(flour).toHaveLength(1)
    expect(flour[0].approximate).toBe(true)
    expect(flour[0]).toMatchObject({ quantity: 525, unit: 'g' })
  })
  it('shows unbridgeable units as one line with both amounts, and warns', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 1, ['2 cups mystery grain'])), meal(planned('b', 'B', 1, ['200 g mystery grain']))])
    expect(find(p, 'mystery grain')).toHaveLength(1)
    expect(find(p, 'mystery grain')[0].name).toMatch(/^Mystery grain: .*(cups?|ml).* \+ .*(g|kg)/)
    expect(p.warnings.join(' ')).toMatch(/cannot be added/)
    expect(new Set(p.items.map((i) => i.lineKey)).size).toBe(p.items.length)
  })
  it('takes the high end of a range', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 1, ['2-3 cloves garlic', '1-2 tbsp honey']))])
    expect(find(p, 'garlic')[0].display).toBe('1 head')
    expect(find(p, 'honey')[0]).toMatchObject({ quantity: 2, unit: 'tbsp' })
  })
  it('sums containers by their own unit', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 1, ['1 can chickpeas'])), meal(planned('b', 'B', 1, ['2 (15 oz) cans chickpeas']))])
    expect(find(p, 'chickpea')[0]).toMatchObject({ quantity: 3, unit: 'can', display: '3 cans' })
  })
  it('keeps fresh and canned tomatoes apart', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 1, ['3 tomatoes', '1 can diced tomatoes']))])
    expect(find(p, 'tomato')[0].aisle).toBe('Produce')
    expect(find(p, 'canned tomato')[0].aisle).toBe('Pantry')
  })
})

describe('scaling', () => {
  it('scales by planned servings over the recipe yield', () => {
    const r = planned('a', 'A', 4, ['400 g rice', '2 eggs'])
    const p = projectShoppingList([meal(r, 8)])
    expect(find(p, 'rice')[0].quantity).toBe(800)
    expect(find(p, 'egg')[0].quantity).toBe(4)
  })
  it('scales down and rounds up to something buyable', () => {
    const r = planned('a', 'A', 4, ['1 onion', '250 g mince'])
    const p = projectShoppingList([meal(r, 1)])
    expect(find(p, 'onion')[0].quantity).toBe(1)
    expect(find(p, 'ground beef')[0].quantity).toBe(70)
  })
  it('the same recipe twice in a week counts twice', () => {
    const r = planned('a', 'A', 2, ['200 g pasta'])
    const p = projectShoppingList([meal(r), meal(r)])
    expect(find(p, 'pasta')[0].quantity).toBe(400)
    expect(find(p, 'pasta')[0].recipes).toHaveLength(1)
    expect(p.mealCount).toBe(2)
    expect(p.recipeCount).toBe(1)
  })
  it('warns and does not scale a recipe with no yield', () => {
    const r = planned('a', 'A', 0, ['200 g pasta'])
    const p = projectShoppingList([meal(r, 4)])
    expect(p.warnings.join(' ')).toMatch(/no yield/)
    expect(find(p, 'pasta')[0].quantity).toBe(200)
  })
  it('ignores meals without a recipe', () => {
    const p = projectShoppingList([{ servings: 2, recipe: null }])
    expect(p.items).toEqual([])
    expect(p.mealCount).toBe(0)
  })
})

describe('staples and optional', () => {
  it('leaves salt, pepper, water and small oil off the list but reports them', () => {
    const r = planned('a', 'A', 2, ['salt and pepper, to taste', '2 tbsp olive oil', '500 ml water', '1 onion'])
    const p = projectShoppingList([meal(r)])
    expect(p.items.map((i) => i.itemKey)).toEqual(['onion'])
    expect(p.covered.map((c) => c.itemKey).sort()).toEqual(['olive oil', 'pepper', 'salt', 'water'])
  })
  it('keeps a lot of oil on the list', () => {
    const r = planned('a', 'A', 2, ['500 ml olive oil'])
    expect(find(projectShoppingList([meal(r)]), 'olive oil')).toHaveLength(1)
  })
  it('can be told to list staples', () => {
    const r = planned('a', 'A', 2, ['1 tsp salt'])
    expect(find(projectShoppingList([meal(r)], [], { assumeStaples: false }), 'salt')).toHaveLength(1)
  })
  it('flags optional-only items and leaves optional amounts out of totals', () => {
    const a = planned('a', 'A', 1, ['1 cup walnuts (optional)', '1 cup rice'])
    const b = planned('b', 'B', 1, ['1 cup rice', '1 cup walnuts'])
    const p = projectShoppingList([meal(a)])
    expect(find(p, 'walnut')[0].optional).toBe(true)
    const both = projectShoppingList([meal(a), meal(b)])
    expect(find(both, 'walnut')[0].optional).toBe(false)
    expect(projectShoppingList([meal(a)], [], { optional: 'skip' }).items.map((i) => i.itemKey)).toEqual(['rice'])
  })
  it('lists an item with no amount once', () => {
    const r = planned('a', 'A', 2, ['fresh parsley, for garnish', '1 bunch parsley'])
    const p = projectShoppingList([meal(r)])
    expect(find(p, 'parsley')).toHaveLength(1)
    expect(find(p, 'parsley')[0].display).toBe('1 bunch')
  })
  it('lists a no-amount item when nothing else measures it', () => {
    const p = projectShoppingList([meal(planned('a', 'A', 2, ['lemon wedges, for serving']))])
    expect(p.items[0]).toMatchObject({ quantity: null, display: '' })
  })
})

describe('pantry', () => {
  const r = planned('a', 'A', 2, ['500 g potatoes', '2 onions', '1 cup milk', '200 g butter'])
  it('removes what the pantry fully covers', () => {
    const p = projectShoppingList([meal(r)], [{ itemKey: 'potato', quantity: 1, unit: 'kg' }])
    expect(find(p, 'potato')).toEqual([])
    expect(p.covered).toContainEqual(expect.objectContaining({ itemKey: 'potato', reason: 'pantry' }))
  })
  it('subtracts a partial amount', () => {
    const p = projectShoppingList([meal(r)], [{ itemKey: 'potato', quantity: 200, unit: 'g' }])
    expect(find(p, 'potato')[0].quantity).toBe(300)
    expect(find(p, 'potato')[0].notes.join(' ')).toMatch(/you have some/)
  })
  it('compares across units through density', () => {
    const p = projectShoppingList([meal(r)], [{ itemKey: 'milk', quantity: 500, unit: 'ml' }])
    expect(find(p, 'milk')).toEqual([])
  })
  it('compares a count with a mass for a food with a piece weight', () => {
    const p = projectShoppingList([meal(r)], [{ itemKey: 'onion', quantity: 400, unit: 'g' }])
    expect(find(p, 'onion')).toEqual([])
  })
  it('a pantry item with no amount covers the need', () => {
    const p = projectShoppingList([meal(r)], [{ itemKey: 'butter', quantity: null, unit: null }])
    expect(find(p, 'butter')).toEqual([])
    expect(p.covered).toContainEqual(expect.objectContaining({ itemKey: 'butter', reason: 'pantry-unknown-amount' }))
    const strict = projectShoppingList([meal(r)], [{ itemKey: 'butter', quantity: null, unit: null }], { quantitylessPantryCovers: false })
    expect(find(strict, 'butter')).toHaveLength(1)
  })
  it('ignores expired stock', () => {
    const p = projectShoppingList([meal(r)], [{ itemKey: 'milk', quantity: 2, unit: 'l', expiresOn: '2026-11-01' }], { today: '2026-11-06' })
    expect(find(p, 'milk')).toHaveLength(1)
  })
  it('can be switched off', () => {
    const p = projectShoppingList([meal(r)], [{ itemKey: 'potato', quantity: 1, unit: 'kg' }], { usePantry: false })
    expect(find(p, 'potato')).toHaveLength(1)
  })
})

describe('aisles and order', () => {
  const r = planned('a', 'A', 2, ['1 onion', '200 g chicken breast', '1 cup milk', '200 g flour', '1 loaf bread', '1 bag frozen peas', '1 tsp cumin', '1 can chickpeas'])
  const p = projectShoppingList([meal(r)])
  it('groups by aisle in store order', () => {
    const aisles = p.items.map((i) => i.aisle)
    const order = ['Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery', 'Frozen', 'Pantry']
    const idx = aisles.map((a) => order.indexOf(a))
    expect(idx).toEqual([...idx].sort((a, b) => a - b))
    expect(new Set(aisles)).toEqual(new Set(order))
  })
  it('puts shelves in the aisle', () => {
    expect(find(p, 'cumin')[0].shelf).toBe('spices')
  })
  it('uses user aisle overrides', () => {
    const q = projectShoppingList([meal(planned('a', 'A', 1, ['1 cup oat milk']))], [], { aisleOverrides: { 'oat milk': { aisle: 'Dairy & Eggs' } } })
    expect(q.items[0].aisle).toBe('Dairy & Eggs')
  })
  it('keeps the line key when the unit changes with the amount', () => {
    const small = projectShoppingList([meal(planned('a', 'A', 1, ['900 g potatoes']))])
    const big = projectShoppingList([meal(planned('a', 'A', 1, ['1100 g potatoes']))])
    expect(small.items[0].unit).toBe('g')
    expect(big.items[0].unit).toBe('kg')
    expect(small.items[0].lineKey).toBe(big.items[0].lineKey)
    expect(small.items[0].lineKey).toBe('potato|mass')
  })
  it('gives every line a unique stable key', () => {
    const again = projectShoppingList([meal(r)])
    expect(again.items.map((i) => i.lineKey)).toEqual(p.items.map((i) => i.lineKey))
    expect(new Set(p.items.map((i) => i.lineKey)).size).toBe(p.items.length)
  })
})

describe('unit systems', () => {
  it('shows US units when asked', () => {
    const r = planned('a', 'A', 1, ['500 g beef', '500 ml milk'])
    const p = projectShoppingList([meal(r)], [], { unitSystem: 'us' })
    expect(find(p, 'beef')[0].unit).toBe('lb')
    expect(find(p, 'milk')[0].unit).toBe('cup')
    expect(find(p, 'milk')[0].display).toBe('2¼ cups')
  })
  it('starts from US amounts and shows metric', () => {
    const r = planned('a', 'A', 1, ['1 lb ground beef', '2 cups milk'])
    const p = projectShoppingList([meal(r)])
    expect(find(p, 'ground beef')[0]).toMatchObject({ unit: 'g', quantity: 460 })
    expect(find(p, 'milk')[0]).toMatchObject({ unit: 'ml', quantity: 480 })
  })
})

describe('displayAmount', () => {
  it('formats', () => {
    expect(displayAmount(null, null)).toBe('')
    expect(displayAmount(3, null)).toBe('3')
    expect(displayAmount(1.5, 'cup')).toBe('1½ cups')
    expect(displayAmount(1, 'clove')).toBe('1 clove')
  })
})

describe('review fixes', () => {
  const one = (lines: string[], servings = 2, base = 2) => projectShoppingList([{ servings, recipe: planned('a', 'A', base, lines) }])
  it('keeps the tick key when servings push spoons past 60 ml', () => {
    const small = one(['3 tbsp flour'], 4, 4).items.find((i) => i.itemKey === 'flour')!
    const big = one(['3 tbsp flour'], 8, 4).items.find((i) => i.itemKey === 'flour')!
    expect(big.lineKey).toBe(small.lineKey)
  })
  it('marks only the converted line approximate', () => {
    const p = one(['1 can chickpeas', '200 g chickpeas'])
    const lines = p.items.filter((i) => i.itemKey.includes('chickpea'))
    expect(lines).toHaveLength(1)
    expect(lines[0].name).toMatch(/can.* \+ /)
    expect(p.warnings.some((w) => /cannot be added/.test(w))).toBe(true)
  })
  it('reads a bare oz as fluid ounces for liquids', () => {
    const ml = one(['8 oz milk', '1 cup milk']).items.find((i) => i.itemKey === 'milk')!
    expect(ml.unit).toBe('ml')
    expect(ml.quantity).toBeGreaterThan(470)
  })
  it('keeps "2 cloves" on the list', () => {
    const p = one(['2 cloves'])
    expect(p.items.length).toBe(1)
  })
  it('keeps an unparsed line as written', () => {
    const p = projectShoppingList([{ servings: 2, recipe: { id: 'a', title: 'A', servings: 2, ingredients: [{ quantity: null, quantityMax: null, unit: null, item: '', itemKey: '', optional: false, raw: 'something odd' }] } }])
    expect(p.items.map((i) => i.name.toLowerCase())).toContain('something odd')
  })
})
