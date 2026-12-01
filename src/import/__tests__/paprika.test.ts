// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { gzipSync } from 'node:zlib'
import { importPaprika, parseNutritionText, paprikaToRecipe } from '../paprika'
import { importRecipeFromText } from '../text-recipe'
import { listZip } from '../zip'
import { makeZip, paprikaEntry } from './zip-helper'

const pancakes = {
  uid: 'A1B2C3D4-0001',
  name: 'Fluffy Pancakes',
  ingredients: '1 1/2 cups all-purpose flour\n3 1/2 tsp baking powder\n1 tbsp white sugar\n1 1/4 cups milk\n1 egg\n3 tbsp butter, melted',
  directions: 'Sift the dry ingredients together.\nMake a well and pour in milk, egg and melted butter; mix until smooth.\nHeat a lightly oiled griddle over medium-high heat. Cook 2 to 3 minutes per side until golden.',
  servings: '4 servings',
  prep_time: '10 min',
  cook_time: '15 mins',
  total_time: '25 min',
  source: 'Grandma',
  source_url: 'https://example.com/pancakes',
  notes: 'Double for a crowd.',
  nutritional_info: 'Calories: 320; Protein: 9 g; Total Carbohydrate 42 g; Total Fat 12 g',
  categories: ['Breakfast', 'Family favourites'],
  rating: 4,
  photo_data: 'aGVsbG8=',
}
const stew = {
  uid: 'A1B2C3D4-0002',
  name: 'Lentil Stew',
  ingredients: 'For the base:\n2 tbsp olive oil\n1 onion, diced\nFor the stew:\n250 g red lentils\n1 L vegetable stock\nsalt and pepper',
  directions: '1. Soften the onion in the oil for 8 minutes.\n2. Add lentils and stock; simmer 25 minutes.\n3. Season.',
  servings: 'Serves 4-6',
  total_time: '1 hr 5 mins',
  rating: 0,
  categories: [],
}

describe('importPaprika', () => {
  const zip = makeZip([
    { name: 'Fluffy Pancakes.paprikarecipe', data: paprikaEntry(pancakes) },
    { name: 'Lentil Stew.paprikarecipe', data: paprikaEntry(stew), method: 0 },
    { name: 'broken.paprikarecipe', data: new Uint8Array([1, 2, 3]) },
    { name: 'readme.txt', data: new TextEncoder().encode('ignore me') },
  ])

  it('reads every good entry and warns about the bad one', async () => {
    const { recipes, warnings } = await importPaprika(zip)
    expect(recipes.map((r) => r.title)).toEqual(['Fluffy Pancakes', 'Lentil Stew'])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('broken.paprikarecipe')
  })

  it('maps fields', async () => {
    const [p] = (await importPaprika(zip)).recipes
    expect(p.source).toBe('paprika')
    expect(p.externalId).toBe('A1B2C3D4-0001')
    expect(p.sourceUrl).toBe('https://example.com/pancakes')
    expect(p.author).toBe('Grandma')
    expect(p.servings).toBe(4)
    expect(p.prepSec).toBe(600)
    expect(p.cookSec).toBe(900)
    expect(p.totalSec).toBe(1500)
    expect(p.rating).toBe(4)
    expect(p.tags).toEqual(['breakfast', 'family favourites'])
    expect(p.category).toEqual(['Breakfast'])
    expect(p.imageBase64).toBe('aGVsbG8=')
    expect(p.notes).toBe('Double for a crowd.')
    expect(p.nutrition).toMatchObject({ kcal: 320, proteinG: 9, carbG: 42, fatG: 12 })
  })

  it('parses ingredients and directions', async () => {
    const [p, s] = (await importPaprika(zip)).recipes
    expect(p.ingredients).toHaveLength(6)
    expect(p.ingredients[0].parsed).toMatchObject({ quantity: 1.5, unit: 'cup', itemKey: 'flour' })
    expect(p.steps).toHaveLength(3)
    expect(p.steps[2].timers[0]).toMatchObject({ seconds: 120, secondsMax: 180 })
    expect(s.steps).toHaveLength(3)
    expect(s.steps[0].text.startsWith('Soften')).toBe(true)
  })

  it('keeps ingredient group headings and splits salt and pepper', async () => {
    const [, s] = (await importPaprika(zip)).recipes
    expect(s.ingredients.map((i) => i.group)).toEqual(['base', 'base', 'stew', 'stew', 'stew', 'stew'])
    expect(s.ingredients.map((i) => i.parsed.itemKey).slice(-2)).toEqual(['salt', 'pepper'])
    expect(s.servings).toBe(4)
    expect(s.servingsMax).toBe(6)
    expect(s.totalSec).toBe(3900)
    expect(s.rating).toBeNull()
  })

  it('accepts a single gzipped .paprikarecipe and plain JSON', async () => {
    const one = await importPaprika(paprikaEntry(pancakes))
    expect(one.recipes).toHaveLength(1)
    const plain = await importPaprika(new TextEncoder().encode(JSON.stringify(stew)))
    expect(plain.recipes[0].title).toBe('Lentil Stew')
  })

  it('reports garbage instead of throwing', async () => {
    for (const bytes of [new Uint8Array(), new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), new TextEncoder().encode('not json'), new Uint8Array(gzipSync('[]'))]) {
      const r = await importPaprika(bytes)
      expect(r.recipes).toEqual([])
      expect(r.warnings.length).toBeGreaterThan(0)
    }
  })

  it('lists zip entries', () => {
    expect(listZip(zip).map((e) => e.name)).toEqual(['Fluffy Pancakes.paprikarecipe', 'Lentil Stew.paprikarecipe', 'broken.paprikarecipe', 'readme.txt'])
  })

  it('flags a recipe with no title', () => {
    expect(paprikaToRecipe({}).warnings).toContain('no title')
  })
})

describe('parseNutritionText', () => {
  it('reads common layouts', () => {
    expect(parseNutritionText('320 calories, 12 g fat')).toMatchObject({ kcal: 320, fatG: 12 })
    expect(parseNutritionText('Per serving: Energy 450 kcal, Protein 20g, Carbohydrates 50g, Fibre 6g')).toMatchObject({ kcal: 450, proteinG: 20, carbG: 50, fiberG: 6 })
    expect(parseNutritionText('good for you')).toBeNull()
    expect(parseNutritionText(null)).toBeNull()
  })
})

describe('importRecipeFromText', () => {
  const text = `Weeknight Dal
Serves 4
Total time: 40 minutes

Ingredients
1 cup red lentils
1 tbsp ghee
2 cloves garlic, minced
1 tsp turmeric

Method
Rinse the lentils. Simmer in 3 cups water for 20 minutes.
Fry the garlic in the ghee and stir in.`
  it('reads a pasted recipe', () => {
    const r = importRecipeFromText(text)!
    expect(r.title).toBe('Weeknight Dal')
    expect(r.servings).toBe(4)
    expect(r.totalSec).toBe(2400)
    expect(r.ingredients).toHaveLength(4)
    expect(r.steps).toHaveLength(2)
    expect(r.steps[0].timers[0].seconds).toBe(1200)
  })
  it('returns null when it is not a recipe', () => {
    expect(importRecipeFromText('hello world')).toBeNull()
  })
})
