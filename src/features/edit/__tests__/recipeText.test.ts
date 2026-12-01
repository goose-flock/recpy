// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import { importRecipes } from '../../../import/to-repo'
import { importRecipesFromHtml } from '../../../import/html-recipe'
import { importRecipeFromText } from '../../../import/text-recipe'
import { draft } from '../../add/draft'
import {
  ERROR_NO_CONTENT, ERROR_NO_TITLE, fieldsToImported, importedToFields, parseIngredientsText, parseStepsText, recipeToText, textToRecipeInput, unsureLines,
} from '../recipeText'

const FIX = join(__dirname, '..', '..', '..', 'import', 'fixtures')
const pages = readdirSync(FIX).filter((f) => /^[1-5]-.*\.html$/.test(f))

describe('recipeToText and textToRecipeInput', () => {
  it('round-trips every fixture recipe (ingredients, groups, steps, sections)', async () => {
    const { repos } = await setup()
    for (const name of pages) {
      const { recipes } = importRecipesFromHtml(readFileSync(join(FIX, name), 'utf8'), { url: `https://x.example/${name}` })
      expect(recipes.length, name).toBeGreaterThan(0)
      const summary = await importRecipes(repos, recipes)
      for (const id of summary.recipeIds) {
        const rec = (await repos.recipes.get(id))!
        const fields = recipeToText(rec)
        const res = textToRecipeInput(fields)
        expect(res.ok, `${name}: ${rec.title}`).toBe(true)
        if (!res.ok) continue
        expect(res.input.title).toBe(rec.title)
        expect(res.input.servings).toBe(rec.servings)
        expect(res.input.steps?.map((s) => [s.section ?? null, s.text])).toEqual(rec.steps.map((s) => [s.section, s.instruction]))
        const saved = await repos.recipes.create({ ...res.input, title: `${rec.title} (copy)` })
        expect(saved.ingredients.map((i) => [i.group, i.raw])).toEqual(rec.ingredients.map((i) => [i.group, i.raw]))
        expect(saved.steps.map((s) => [s.section, s.instruction])).toEqual(rec.steps.map((s) => [s.section, s.instruction]))
      }
    }
  })

  it('writes a group heading as its own line and reads it back', () => {
    const text = 'For the sauce:\n2 tbsp soy sauce\n1 tsp sugar\n\nNoodles:\n200 g noodles'
    const e = parseIngredientsText(text)
    expect(e).toEqual([
      { group: 'sauce', line: '2 tbsp soy sauce' },
      { group: 'sauce', line: '1 tsp sugar' },
      { group: 'Noodles', line: '200 g noodles' },
    ])
  })

  it('skips blank lines and keeps order', () => {
    expect(parseIngredientsText('\n\n1 egg\n\n\n2 cups flour\n').map((e) => e.line)).toEqual(['1 egg', '2 cups flour'])
  })

  it('splits steps by line, strips numbering, keeps # sections', () => {
    expect(parseStepsText('# Sauce\nMix it.\n2. Heat it.\n# Serve\nEat.')).toEqual([
      { section: 'Sauce', text: 'Mix it.' },
      { section: 'Sauce', text: 'Heat it.' },
      { section: 'Serve', text: 'Eat.' },
    ])
  })

  it('splits a numbered blob on one line', () => {
    expect(parseStepsText('1. Chop the onion. 2. Fry the onion. 3. Eat.').map((s) => s.text)).toEqual(['Chop the onion.', 'Fry the onion.', 'Eat.'])
  })

  it('lists lines the parser is unsure of', () => {
    const unsure = unsureLines('2 cups flour\n3')
    expect(unsure).toContain('3')
    expect(unsure).not.toContain('2 cups flour')
  })
})

describe('textToRecipeInput: fields and errors', () => {
  const base = { title: 'Soup', servings: '4', totalMinutes: '', prepMinutes: '', cookMinutes: '', ingredients: '1 onion', steps: 'Boil it for 10 minutes.', tags: '', notes: '' }
  it('asks for a title', () => {
    expect(textToRecipeInput({ ...base, title: '  ' })).toEqual({ ok: false, error: ERROR_NO_TITLE })
  })
  it('asks for an ingredient or a step', () => {
    expect(textToRecipeInput({ ...base, ingredients: '', steps: '' })).toEqual({ ok: false, error: ERROR_NO_CONTENT })
    expect(textToRecipeInput({ ...base, ingredients: '' }).ok).toBe(true)
  })
  it('clamps servings to 1..99 and falls back to 4', () => {
    expect((textToRecipeInput({ ...base, servings: '12' }) as { ok: true; input: { servings: number } }).input.servings).toBe(12)
    expect((textToRecipeInput({ ...base, servings: '0' }) as { ok: true; input: { servings: number } }).input.servings).toBe(4)
    expect((textToRecipeInput({ ...base, servings: '500' }) as { ok: true; input: { servings: number } }).input.servings).toBe(4)
    expect((textToRecipeInput({ ...base, servings: 'abc' }) as { ok: true; input: { servings: number } }).input.servings).toBe(4)
  })
  it('turns minutes into seconds; prep + cook fill a missing total', () => {
    const a = textToRecipeInput({ ...base, totalMinutes: '35' })
    expect(a.ok && a.input.totalSec).toBe(2100)
    const b = textToRecipeInput({ ...base, prepMinutes: '10', cookMinutes: '25' })
    expect(b.ok && [b.input.prepSec, b.input.cookSec, b.input.totalSec]).toEqual([600, 1500, 2100])
  })
  it('splits tags by comma, lower-cases and drops duplicates', () => {
    const r = textToRecipeInput({ ...base, tags: 'Soup, quick ,SOUP,, vegan' })
    expect(r.ok && r.input.tags).toEqual(['soup', 'quick', 'vegan'])
  })
  it('detects timers in the steps', () => {
    const r = textToRecipeInput(base)
    expect(r.ok && r.input.steps?.[0].timers?.[0]?.seconds).toBe(600)
  })
})

describe('draft mode', () => {
  it('saves through importRecipes and keeps the source, URL, image and author of the import', async () => {
    const { repos } = await setup()
    const { recipes } = importRecipesFromHtml(readFileSync(join(FIX, '1-wprm-yoast-graph.html'), 'utf8'), { url: 'https://skillet.example/lemon-herb-chicken/' })
    const held = recipes[0]
    draft.hold(held)
    expect(draft.get()).toBe(held)
    const fields = { ...importedToFields(draft.get()!), title: 'Lemon chicken, my way', servings: '6' }
    const r = fieldsToImported(held, fields)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const summary = await importRecipes(repos, [r.recipe])
    expect(summary.created).toBe(1)
    const saved = (await repos.recipes.get(summary.recipeIds[0]))!
    expect(saved.title).toBe('Lemon chicken, my way')
    expect(saved.servings).toBe(6)
    expect(saved.source).toBe('jsonld')
    expect(saved.sourceUrl).toBe(held.sourceUrl)
    expect(saved.imageUrl).toBe(held.imageUrl)
    expect(saved.author).toBe('Alex Example')
    draft.clear()
    expect(draft.get()).toBeNull()
  })
  it('a text draft keeps source text', async () => {
    const { repos } = await setup()
    const held = importRecipeFromText('Toast\nIngredients\n2 slices bread\n1 tbsp butter\nMethod\nToast the bread. Butter it.')!
    const r = fieldsToImported(held, importedToFields(held))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const s = await importRecipes(repos, [r.recipe])
    expect((await repos.recipes.get(s.recipeIds[0]))!.source).toBe('text')
  })
  it('refuses an empty edit', () => {
    const held = importRecipeFromText('Toast\nIngredients\n2 slices bread\nMethod\nToast it.')!
    const r = fieldsToImported(held, { ...importedToFields(held), title: '' })
    expect(r).toEqual({ ok: false, error: ERROR_NO_TITLE })
  })
})
