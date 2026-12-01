// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { classifyPaste } from '../classify'
import { initialFlow, reduceFlow } from '../importFlow'

const paste = (text: string) => reduceFlow(initialFlow, { type: 'input', classified: classifyPaste(text) })

describe('a pasted recipe with no headings', () => {
  const shapes = [
    'Bread and rice\nServes 1\n1 loaf of bread\n100 g rice\nMix it.',
    'Bread and rice\nServes 1\n1 loaf of bread\n100 g rice\n1. Mix it.',
    'Bread and rice\nServes 1\n1 loaf of bread\n100 g rice\nEat it.',
    'Mix and match\nServes 1\n1 loaf of bread\n100 g rice\nMix it.',
  ]
  it.each(shapes)('is a recipe with ingredients and a step: %j', (text) => {
    expect(classifyPaste(text).kind).toBe('recipe')
    const s = paste(text)
    if (s.name !== 'preview') throw new Error(`expected a preview, got ${s.name}`)
    expect(s.preview.kind).toBe('recipe')
    const r = s.preview.recipe
    expect(r.title).toMatch(/^(Bread and rice|Mix and match)$/)
    expect(r.servings).toBe(1)
    expect(r.ingredients.map((i) => [i.parsed.quantity, i.parsed.unit, i.parsed.item])).toEqual([
      [1, null, expect.stringMatching(/loaf.*bread/)],
      [100, 'g', 'rice'],
    ])
    expect(r.steps).toHaveLength(1)
  })

  it('reads the exact failing shape: title, Serves 1, two ingredient lines, one step', () => {
    const s = paste('Rice and bread\nServes 1\n1 loaf of bread\n100 g rice\nMix it.')
    expect(s.name).toBe('preview')
    if (s.name === 'preview') {
      expect(s.preview.recipe.ingredients).toHaveLength(2)
      expect(s.preview.recipe.steps.map((x) => x.text)).toEqual(['Mix it.'])
    }
  })

  it('a title and ingredients with no step stays unreadable', () => {
    expect(paste('Bread and rice\nServes 1\n1 loaf of bread\n100 g rice').name).toBe('unreadable-text')
  })
})

describe('a caption stays a caption', () => {
  it('prose is a caption and cannot be read', () => {
    const text = 'Made this for dinner tonight and it was so good, my kids ate all of it. Will make again next week.'
    expect(classifyPaste(text).kind).toBe('caption')
    expect(paste(text).name).toBe('unreadable-text')
  })
  it('a post with hashtags and a list of amounts is still a caption', () => {
    const text = 'Crispy gnocchi\n500 g gnocchi\n250 g cherry tomatoes\nPan fry the gnocchi until golden\n#dinner #easyrecipes'
    expect(classifyPaste(text).kind).toBe('caption')
    const s = paste(text)
    if (s.name !== 'preview') throw new Error(`expected a preview, got ${s.name}`)
    expect(s.preview.kind).toBe('caption')
  })
})

describe('a recipe with headings is unchanged', () => {
  const text = 'Pancakes\nServes 4\nIngredients\n2 eggs\n1 cup flour\nMethod\nMix and fry.'
  it('is a recipe read by the headed reader', () => {
    expect(classifyPaste(text).kind).toBe('recipe')
    const s = paste(text)
    if (s.name !== 'preview') throw new Error(`expected a preview, got ${s.name}`)
    expect(s.preview.kind).toBe('recipe')
    expect(s.preview.recipe.title).toBe('Pancakes')
    expect(s.preview.recipe.ingredients).toHaveLength(2)
    expect(s.preview.recipe.steps).toHaveLength(1)
  })
})
