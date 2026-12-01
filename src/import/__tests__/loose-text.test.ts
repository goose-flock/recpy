// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { importLooseText } from '../loose-text'
import type { ImportedRecipe } from '../types'

const DIR = join(__dirname, '..', 'fixtures', 'captions')

/** What a person checks: the title, the yield, each ingredient as quantity|unit|item|prep, each step, the warnings. */
export function summarize(r: ImportedRecipe) {
  return {
    title: r.title,
    servings: r.servings,
    ingredients: r.ingredients.map((i) => `${i.parsed.quantity ?? ''}|${i.parsed.unit ?? ''}|${i.parsed.item}|${i.parsed.prep ?? ''}`),
    steps: r.steps.map((s) => s.text),
    warnings: r.warnings,
  }
}

describe('importLooseText: caption fixtures', () => {
  const names = readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort()
  it('has the fixtures', () => {
    expect(names.length).toBeGreaterThanOrEqual(7)
  })
  for (const name of names) {
    const expectedFile = join(DIR, name.replace(/\.txt$/, '.json'))
    it(`${name} matches its expected JSON`, () => {
      const r = importLooseText(readFileSync(join(DIR, name), 'utf8'))
      const expected = JSON.parse(readFileSync(expectedFile, 'utf8')) as ReturnType<typeof summarize> | null
      expect(r === null ? null : summarize(r)).toEqual(expected)
    })
  }
})

describe('importLooseText: the 03 caption', () => {
  const r = importLooseText(readFileSync(join(DIR, '1-gnocchi.txt'), 'utf8'))!
  it('titles it from the first line of food words', () => {
    expect(r.title).toBe('Crispy gnocchi with burrata')
  })
  it('finds 7 ingredients and 3 steps', () => {
    expect(r.ingredients).toHaveLength(7)
    expect(r.steps).toHaveLength(3)
  })
  it('keeps the source as text with no link, drops the hashtags, defaults the servings with a warning', () => {
    expect(r.source).toBe('text')
    expect(r.sourceUrl).toBeNull()
    expect(JSON.stringify(r)).not.toMatch(/easydinner|weeknightmeals/)
    expect(r.servings).toBe(2)
    expect(r.warnings).toContain('no servings in the text, set to 2')
  })
  it('splits the one step line at verbs, not at every comma', () => {
    expect(r.steps.map((s) => s.text)).toEqual(['Pan fry the gnocchi in oil until golden (8 min)', 'Add tomatoes + garlic, 5 more min', 'Tear burrata over the top'])
  })
  it('detects the timer inside a step', () => {
    expect(r.steps[0].timers[0]?.seconds).toBe(480)
  })
})

describe('importLooseText: cleaning', () => {
  it('drops emoji, mentions and link-in-bio lines', () => {
    const r = importLooseText('Black bean tacos 🌮 @someone\n🧅 1 onion, diced\n🌮 8 tortillas\nFry the onion until soft\nlink in bio for the full video')!
    expect(r.title).toBe('Black bean tacos')
    expect(r.ingredients.map((i) => i.parsed.item)).toEqual(['onion', 'tortillas'])
    expect(r.steps).toHaveLength(1)
  })
  it('reads keycap emoji as numbered steps', () => {
    const r = importLooseText('Eggs on toast\n2 eggs\n2 slices bread\n1️⃣ Toast the bread\n2️⃣ Fry the eggs')!
    expect(r.steps.map((s) => s.text)).toEqual(['Toast the bread', 'Fry the eggs'])
  })
  it('reads a yield line', () => {
    const r = importLooseText('Pancakes\nServes 4\n200 g flour\n2 eggs\nWhisk everything together')!
    expect(r.servings).toBe(4)
    expect(r.warnings).toEqual([])
  })
  it('names an untitled paste "Pasted recipe" with a warning', () => {
    const r = importLooseText('200 g flour\n2 eggs\nWhisk everything together')!
    expect(r.title).toBe('Pasted recipe')
    expect(r.warnings.some((w) => /title/.test(w))).toBe(true)
  })
  it('does not read "5 more min" as an ingredient', () => {
    const r = importLooseText('Toast\n2 slices bread\n1 tbsp butter\nFry the bread in butter\n5 more min')!
    expect(r.ingredients).toHaveLength(2)
  })
})

describe('importLooseText: a title and the first amount on one line', () => {
  it('takes the words before the first amount as the title', () => {
    const r = importLooseText('Lemon pasta 200 g spaghetti, 1 lemon, 2 tbsp olive oil, 30 g parmesan\nBoil the spaghetti for 10 minutes')!
    expect(r.title).toBe('Lemon pasta')
    expect(r.ingredients.map((i) => i.parsed.item)).toEqual(['spaghetti', 'lemon', 'olive oil', 'parmesan'])
  })
})

describe('importLooseText: nothing to find', () => {
  it('returns null for an empty or a chatty text', () => {
    expect(importLooseText('')).toBeNull()
    expect(importLooseText('😍😍😍 #yum')).toBeNull()
    expect(importLooseText('Sunday vibes, best brunch spot in town!')).toBeNull()
  })
  it('returns null with fewer than 2 ingredients', () => {
    expect(importLooseText('Toast\n2 slices bread\nToast the bread until golden')).toBeNull()
  })
  it('returns null with no step', () => {
    expect(importLooseText('Shopping\n2 eggs\n3 tomatoes\n1 onion')).toBeNull()
  })
})
