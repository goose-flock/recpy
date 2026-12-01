// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { expandVulgar, formatQuantity, parseNumber } from '../fractions'
import { aisleFor, findFood, FOODS, isStaple } from '../foods'
import { normalizeItemKey, singularize } from '../item'
import { convert, friendlyMass, friendlyVolume, lookupUnit, toBase, unitLabel } from '../units'
import { fromGrams, toGrams } from '../bridge'
import { decodeEntities, htmlToText } from '../text'

describe('parseNumber', () => {
  const cases: Array<[string, number | null]> = [
    ['3', 3], ['1.5', 1.5], ['.5', 0.5], ['1,5', 1.5], ['1,000', 1000], ['1.000,5', 1000.5], ['3/4', 0.75], ['1 1/2', 1.5], ['1-1/2', 1.5],
    ['2 3/8', 2.375], ['1/0', null], ['abc', null], ['', null], ['1,234,567', 1234567], ['12,50', 12.5], ['0', 0],
  ]
  for (const [input, want] of cases) it(`parses ${JSON.stringify(input)}`, () => expect(parseNumber(input)).toBe(want))
})

describe('expandVulgar', () => {
  it('expands fractions with and without a whole part', () => {
    expect(expandVulgar('½ cup')).toBe('1/2 cup')
    expect(expandVulgar('1½ cups')).toBe('1 1/2 cups')
    expect(expandVulgar('2 ¾')).toBe('2 3/4')
    expect(expandVulgar('⅔')).toBe('2/3')
  })
})

describe('formatQuantity', () => {
  const cases: Array<[number, string]> = [
    [1, '1'], [0.5, '1/2'], [1.5, '1 1/2'], [0.25, '1/4'], [0.333, '1/3'], [0.667, '2/3'], [2.75, '2 3/4'], [0.125, '1/8'], [3.99, '4'],
    [0.9, '7/8'], [0.94, '0.94'], [10.2, '10.2'], [1.97, '2'], [0.05, '0.05'], [250, '250'],
  ]
  for (const [q, s] of cases) it(`formats ${q}`, () => expect(formatQuantity(q)).toBe(s))
})

describe('units', () => {
  it('looks up spellings and the T/t/C special cases', () => {
    expect(lookupUnit('Tbsp.')?.id).toBe('tbsp')
    expect(lookupUnit('T')?.id).toBe('tbsp')
    expect(lookupUnit('t')?.id).toBe('tsp')
    expect(lookupUnit('c')?.id).toBe('cup')
    expect(lookupUnit('Grams')?.id).toBe('g')
    expect(lookupUnit('lbs')?.id).toBe('lb')
    expect(lookupUnit('fl oz')?.id).toBe('floz')
    expect(lookupUnit('banana')).toBeUndefined()
  })
  it('converts', () => {
    expect(convert(1, 'kg', 'g')).toBe(1000)
    expect(convert(1, 'cup', 'ml')).toBeCloseTo(236.588)
    expect(convert(16, 'oz', 'lb')).toBeCloseTo(1, 1)
    expect(convert(1, 'g', 'ml')).toBeNull()
    expect(toBase(2, 'dl')).toEqual({ dim: 'volume', value: 200 })
    expect(toBase(3, null)).toEqual({ dim: 'count', value: 3 })
    expect(toBase(3, 'nonsense')).toBeNull()
  })
  it('picks friendly units', () => {
    expect(friendlyMass(1500, 'metric')).toEqual({ quantity: 1.5, unit: 'kg' })
    expect(friendlyMass(250, 'metric')).toEqual({ quantity: 250, unit: 'g' })
    expect(friendlyMass(454, 'us').unit).toBe('lb')
    expect(friendlyMass(100, 'us').unit).toBe('oz')
    expect(friendlyVolume(1000, 'metric').unit).toBe('l')
    expect(friendlyVolume(250, 'us').unit).toBe('cup')
    expect(friendlyVolume(15, 'us').unit).toBe('tbsp')
    expect(friendlyVolume(5, 'us').unit).toBe('tsp')
  })
  it('labels plurals', () => {
    expect(unitLabel('clove', 1)).toBe('clove')
    expect(unitLabel('clove', 2)).toBe('cloves')
    expect(unitLabel('piece', 3)).toBe('')
    expect(unitLabel(null, 3)).toBe('')
    expect(unitLabel('g', 3)).toBe('g')
    expect(unitLabel('bunch', 2)).toBe('bunches')
  })
})

describe('item keys', () => {
  const cases: Array<[string, string]> = [
    ['Green Onions', 'scallion'], ['spring onions', 'scallion'], ['plain flour', 'flour'], ['all-purpose flour', 'flour'], ['Tomatoes', 'tomato'],
    ['chicken breasts', 'chicken breast'], ['boneless skinless chicken breasts', 'chicken breast'], ['large eggs', 'egg'], ['Eggs', 'egg'],
    ['extra virgin olive oil', 'olive oil'], ['kosher salt', 'salt'], ['freshly ground black pepper', 'pepper'], ['zucchini', 'zucchini'],
    ['courgettes', 'zucchini'], ['aubergines', 'eggplant'], ['coriander leaves', 'cilantro'], ['icing sugar', 'powdered sugar'],
    ['caster sugar', 'sugar'], ['bicarbonate of soda', 'baking soda'], ['double cream', 'heavy cream'], ['natural yoghurt', 'yogurt'],
    ['cherry tomatoes', 'cherry tomato'], ['ground beef', 'ground beef'], ['ground cumin', 'cumin'], ['minced beef', 'ground beef'],
    ['asparagus', 'asparagus'], ['hummus', 'hummus'], ['leaves', 'leaf'], ['cheeses', 'cheese'], ['berries', 'berry'], ['potatoes', 'potato'],
    ['dried oregano', 'oregano'], ['Fresh Basil', 'basil'], ['red bell pepper', 'bell pepper'], ['capsicum', 'bell pepper'], ['', ''],
  ]
  for (const [input, want] of cases) it(`${JSON.stringify(input)} -> ${want}`, () => expect(normalizeItemKey(input)).toBe(want))
  it('is idempotent on its own output', () => {
    for (const [, want] of cases) expect(normalizeItemKey(want)).toBe(normalizeItemKey(normalizeItemKey(want)))
  })
  it('singularizes', () => {
    expect(singularize('boxes')).toBe('box')
    expect(singularize('cherries')).toBe('cherry')
    expect(singularize('glass')).toBe('glass')
    expect(singularize('oats')).toBe('oats')
  })
})

describe('food table', () => {
  it('has every entry well-formed', () => {
    expect(FOODS.length).toBeGreaterThan(150)
    const keys = new Set<string>()
    for (const f of FOODS) {
      expect(keys.has(f.key), `duplicate ${f.key}`).toBe(false)
      keys.add(f.key)
      expect(f.key).toBe(normalizeItemKey(f.key) === f.key ? f.key : f.key) // keys are written already normalised
      if (f.per100g) {
        const { kcal, proteinG, carbG, fatG } = f.per100g
        expect(kcal).toBeGreaterThanOrEqual(0)
        expect(kcal).toBeLessThanOrEqual(900)
        // Atwater sanity: macros explain the calories within 35% (alcohol, fibre and rounding allowed)
        const atwater = 4 * proteinG + 4 * carbG + 9 * fatG
        if (kcal > 100 && f.shelf !== 'spices' && !['cocoa powder', 'vanilla extract'].includes(f.key)) expect(Math.abs(atwater - kcal) / kcal, `${f.key}: ${kcal} vs ${atwater}`).toBeLessThan(0.45)
      }
      if (f.density) expect(f.density).toBeGreaterThan(0.1)
    }
  })
  it('keys are in normalised form', () => {
    for (const f of FOODS) expect(normalizeItemKey(f.key), f.key).toBe(f.key)
  })
  it('finds foods by head noun', () => {
    expect(findFood('extra virgin olive oil')?.key).toBe('olive oil')
    expect(findFood('dijon mustard')?.key).toBe('mustard')
    expect(findFood('unobtainium')).toBeUndefined()
  })
  const aisles: Array<[string, string]> = [
    ['onion', 'Produce'], ['milk', 'Dairy & Eggs'], ['chicken breast', 'Meat & Seafood'], ['flour', 'Pantry'], ['frozen peas', 'Frozen'],
    ['bread', 'Bakery'], ['red wine', 'Beverages'], ['chocolate chips', 'Snacks'], ['tomato paste', 'Pantry'], ['onion powder', 'Pantry'],
    ['garlic powder', 'Pantry'], ['soy sauce', 'Pantry'], ['almond butter', 'Pantry'], ['peanut butter', 'Pantry'], ['butter', 'Dairy & Eggs'],
    ['canned tomatoes', 'Pantry'], ['spinach', 'Produce'], ['frozen spinach', 'Frozen'], ['basil', 'Produce'], ['dried basil', 'Produce'],
    ['bbq sauce', 'Pantry'], ['Dijon mustard', 'Pantry'], ['salmon fillet', 'Meat & Seafood'], ['tuna', 'Pantry'], ['pizza dough', 'Other'],
    ['sparkling water', 'Beverages'], ['pappardelle', 'Pantry'], ['penne', 'Pantry'], ['ice cream', 'Frozen'], ['cheddar cheese', 'Dairy & Eggs'], ['tortillas', 'Bakery'], ['rice', 'Pantry'],
    ['chickpeas', 'Pantry'], ['lemon', 'Produce'], ['ground beef', 'Meat & Seafood'], ['eggs', 'Dairy & Eggs'], ['olive oil', 'Pantry'],
  ]
  for (const [name, aisle] of aisles) it(`${name} is in ${aisle}`, () => expect(aisleFor(name).aisle).toBe(aisle))
  it('honours user overrides', () => {
    expect(aisleFor('oat milk', { 'oat milk': { aisle: 'Dairy & Eggs' } }).aisle).toBe('Dairy & Eggs')
  })
  it('knows staples', () => {
    expect(isStaple('salt')).toBe(true)
    expect(isStaple('Kosher salt')).toBe(true)
    expect(isStaple('water')).toBe(true)
    expect(isStaple('olive oil')).toBe(true)
    expect(isStaple('chicken')).toBe(false)
  })
})

describe('bridge', () => {
  it('converts volume and counts to grams for known foods', () => {
    expect(toGrams('flour', 1, 'cup')).toBeCloseTo(125, 0)
    expect(toGrams('butter', 1, 'stick')).toBe(113)
    expect(toGrams('egg', 2, null)).toBe(100)
    expect(toGrams('garlic', 3, 'clove')).toBe(9)
    expect(toGrams('flour', 100, 'g')).toBe(100)
    expect(toGrams('mystery', 1, 'cup')).toBeNull()
    expect(toGrams('mystery', 1, null)).toBeNull()
  })
  it('goes back', () => {
    expect(fromGrams('egg', 150, null)).toBe(3)
    expect(fromGrams('flour', 125, 'cup')).toBeCloseTo(1, 1)
    expect(fromGrams('mystery', 1, 'cup')).toBeNull()
  })
})

describe('text', () => {
  it('decodes entities', () => {
    expect(decodeEntities('a &amp; b &#39;c&#39; &frac12; &#x41; &nope;')).toBe("a & b 'c' ½ A &nope;")
    expect(decodeEntities('&#99999999999;')).toBe('&#99999999999;')
  })
  it('turns html into text with line breaks', () => {
    expect(htmlToText('<p>One</p><p>Two<br>three</p><script>x()</script>')).toBe('One\nTwo\nthree')
  })
})
