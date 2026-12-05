// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { parseIngredientLine } from '../../../import/ingredient-line'
import { aisleFor } from '../../../lib/foods'
import { formatQuantityPretty } from '../../../lib/fractions'
import { cleanIngredientName } from '../../../lib/ingredientName'
import { planned } from '../../../plan/__tests__/helpers'
import { projectShoppingList, type PlannedIngredient } from '../../../plan/shopping'
import { amountParts, listText, subline } from '../listModel'
import type { SavedListItem } from '../../../data/repo/shopping'

const project = (...recipes: string[][]) => projectShoppingList(recipes.map((l, i) => ({ servings: 2, recipe: planned(`r${i}`, `R${i}`, 2, l) })))
const byName = (p: ReturnType<typeof project>, re: RegExp) => p.items.filter((i) => re.test(i.name))

describe('proper fractions', () => {
  it.each([[1.5, '1½'], [2.5, '2½'], [0.25, '¼'], [1 / 3, '⅓'], [0.75, '¾'], [2, '2'], [12, '12'], [0.5, '½']])('%s reads %s', (q, s) => {
    expect(formatQuantityPretty(q)).toBe(s)
  })
  it('the list row, the displayed amount and the share text use them', () => {
    expect(amountParts({ quantity: 1.5, unit: 'tbsp' })).toEqual({ value: '1½', unit: 'tbsp' })
    const p = project(['1 1/2 tbsp ginger'])
    expect(p.items[0].display).toBe('1½ tbsp')
    const item = { id: 'a', lineKey: 'k', itemKey: 'ginger', name: 'Ginger', quantity: 2.5, unit: 'tsp', aisle: 'Produce', shelf: null, position: 0, checked: false, optional: false, recipes: [], note: null } as SavedListItem
    expect(listText([item])).toBe('2½ tsp ginger')
  })
})

describe('aisles', () => {
  it.each([
    ['canned cherry tomatoes', 'Pantry'], ['tinned chickpeas', 'Pantry'], ['jarred roasted peppers', 'Pantry'], ['canned coconut milk', 'Pantry'],
    ['dried oregano', 'Pantry'], ['dried apricots', 'Pantry'], ['ground cumin', 'Pantry'], ['ground coriander', 'Pantry'],
    ['cherry tomatoes', 'Produce'], ['fresh coriander leaves', 'Produce'], ['ground beef', 'Meat & Seafood'], ['frozen peas', 'Frozen'], ['milk', 'Dairy & Eggs'],
  ])('%s is in %s', (name, aisle) => {
    expect(aisleFor(name).aisle).toBe(aisle)
  })
  it('ground spices are on the spice shelf', () => {
    expect(aisleFor('ground coriander').shelf).toBe('spices')
    expect(aisleFor('dried thyme').shelf).toBe('spices')
    expect(aisleFor('canned cherry tomatoes').shelf).toBe('canned')
  })
  it('canned tomatoes from "2 cans cherry tomatoes" go to the cupboard', () => {
    const l = project(['2 cans cherry tomatoes']).items[0]
    expect(l.aisle).toBe('Pantry')
  })
  it('ground and plain coriander merged into one line stay with the spices', () => {
    const p = project(['1 tbsp ground coriander', '1 tsp coriander'])
    const l = p.items.filter((i) => i.itemKey === 'coriander')
    expect(l).toHaveLength(1)
    expect(l[0]).toMatchObject({ aisle: 'Pantry', shelf: 'spices' })
  })
  it('a teaspoon of plain "coriander" is a spice, fresh coriander leaves stay in produce', () => {
    const p = project(['1 tsp coriander', '1 bunch fresh coriander leaves', '2 tbsp fresh parsley leaves'])
    expect(p.items.find((i) => i.itemKey === 'coriander')).toMatchObject({ aisle: 'Pantry', shelf: 'spices' })
    expect(p.items.find((i) => /coriander/i.test(i.name) && i.itemKey !== 'coriander')?.aisle).toBe('Produce')
    expect(p.items.find((i) => /parsley/i.test(i.name))?.aisle).toBe('Produce')
  })
})

describe('the same ingredient is one line', () => {
  it('garlic by the head and a medium clove merge into garlic', () => {
    const p = project(['2 heads garlic'], ['1 medium cloves garlic'])
    expect(p.items.filter((i) => i.itemKey.includes('garlic'))).toHaveLength(1)
    expect(byName(p, /garlic/i)).toHaveLength(1)
    expect(byName(p, /medium/i)).toHaveLength(0)
  })
  it('data stored by the older parser ("medium cloves garlic" with no unit) still merges', () => {
    const old = (item: string, quantity: number, unit: string | null): PlannedIngredient => ({ quantity, quantityMax: null, unit, item, itemKey: item.toLowerCase(), optional: false })
    const p = projectShoppingList([
      { servings: 2, recipe: { id: 'a', title: 'A', servings: 2, ingredients: [old('garlic', 2, 'head')] } },
      { servings: 2, recipe: { id: 'b', title: 'B', servings: 2, ingredients: [old('Medium cloves garlic', 1, null)] } },
    ])
    expect(p.items.filter((i) => /garlic/i.test(i.name))).toHaveLength(1)
  })
  it('"cloves garlic" and "garlic cloves" are both garlic', () => {
    expect(cleanIngredientName('cloves garlic')).toMatchObject({ name: 'garlic', unit: 'clove' })
    expect(cleanIngredientName('garlic cloves')).toMatchObject({ name: 'garlic', unit: 'clove' })
    expect(cleanIngredientName('large garlic cloves')).toMatchObject({ name: 'garlic', unit: 'clove' })
  })
  it('amounts that cannot convert are one line: "Garlic: 2 heads + 1 clove"-style', () => {
    const p = project(['1 can chickpeas'], ['200 g chickpeas'])
    const l = p.items.filter((i) => i.itemKey.includes('chickpea'))
    expect(l).toHaveLength(1)
    expect(l[0].name).toMatch(/: .*can.* \+ 200 g/)
    expect(l[0].quantity).toBeNull()
  })
  it('amounts that convert are added', () => {
    const p = project(['500 g flour'], ['1 kg flour'])
    expect(p.items.find((i) => i.itemKey === 'flour')).toMatchObject({ quantity: 1.5, unit: 'kg' })
  })
})

describe('preparation words are notes, not the name', () => {
  it('"red chilli deseeded and finely chopped" is "Red chilli"', () => {
    expect(cleanIngredientName('red chilli deseeded and finely chopped')).toMatchObject({ name: 'red chilli', prep: 'deseeded and finely chopped' })
    const p = project(['1 red chilli deseeded and finely chopped'])
    expect(p.items[0].name).toBe('Red chilli')
    expect(p.items[0].notes.join(' ')).toMatch(/deseeded and finely chopped/)
  })
  it.each([
    ['onion, chopped', 'onion'], ['carrot minced', 'carrot'], ['potatoes peeled and diced', 'potatoes'], ['cheddar grated', 'cheddar'],
    ['parsley roughly chopped', 'parsley'], ['lemon wedges to serve', 'lemon wedges'], ['spring onions thinly sliced', 'spring onions'],
  ])('%s -> %s', (raw, name) => {
    expect(cleanIngredientName(raw).name).toBe(name)
    expect(cleanIngredientName(raw).prep).toBeTruthy()
  })
  it('"ground cloves" is the spice, not a count of cloves', () => {
    expect(cleanIngredientName('ground cloves')).toMatchObject({ name: 'ground cloves', unit: null })
    expect(parseIngredientLine('1 tsp ground cloves')).toMatchObject({ item: 'ground cloves', unit: 'tsp' })
    expect(parseIngredientLine('1/2 tsp whole cloves').item).toBe('whole cloves')
    const p = project(['1 tsp ground cloves'])
    expect(p.items[0]).toMatchObject({ name: 'Ground cloves', aisle: 'Pantry', shelf: 'spices' })
    expect(aisleFor('ground sausage').aisle).toBe('Meat & Seafood')
  })
  it('leaves real names alone', () => {
    expect(cleanIngredientName('crushed tomatoes').name).toBe('crushed tomatoes')
    expect(cleanIngredientName('sliced bread').name).toBe('sliced bread')
    expect(cleanIngredientName('chopped tomatoes').name).toBe('chopped tomatoes')
  })
  it('the row shows the prep under the name, with "optional"', () => {
    const base = { optional: false, note: 'deseeded and finely chopped', lineKey: 'chili|' }
    expect(subline(base)).toBe('deseeded and finely chopped')
    expect(subline({ ...base, optional: true })).toBe('optional · deseeded and finely chopped')
    expect(subline({ optional: false, note: 'added by hand', lineKey: 'manual:x' })).toBe('')
  })
})

describe('parse noise', () => {
  it('a tikka masala line with stray brackets and commas comes out clean', () => {
    for (const line of ['3 cloves garlic (peeled ), , minced', 'Garlic ), , minced', '2 tbsp garlic ), , minced', '1 tbsp garlic, ( , minced']) {
      const r = parseIngredientLine(line)
      expect(r.item, line).not.toMatch(/[(),;]/)
      expect(r.prep ?? '', line).not.toMatch(/[(),;]\s*[,)]|^[,)(]/)
      expect(r.note ?? '', line).not.toMatch(/[(),;]\s*[,)]|^[,)(]/)
      expect(r.itemKey, line).toBe('garlic')
    }
    expect(parseIngredientLine('Garlic ), , minced')).toMatchObject({ item: 'Garlic', prep: 'minced' })
  })
  it('the parser moves size and prep words out of new imports', () => {
    expect(parseIngredientLine('1 red chilli deseeded and finely chopped')).toMatchObject({ item: 'red chilli', prep: 'deseeded and finely chopped' })
    expect(parseIngredientLine('1 medium cloves garlic')).toMatchObject({ unit: 'clove', itemKey: 'garlic' })
  })
})
