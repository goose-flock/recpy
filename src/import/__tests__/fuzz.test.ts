// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { importRecipesFromHtml } from '../html-recipe'
import { parseIngredientLine, parseIngredientLines } from '../ingredient-line'
import { importPaprika } from '../paprika'
import { detectTimers, splitInstructionText } from '../steps'
import { importRecipeFromText } from '../text-recipe'
import { mulberry32 } from '../../plan/planner'
import { formatQuantity, parseNumber } from '../../lib/fractions'
import { normalizeItemKey } from '../../lib/item'

const ALPHABET = ['1', '2', '3', '/', '-', '–', ' ', ' ', 'cup', 'g', 'tbsp', 'of', 'a', 'x', '(', ')', ',', '.', '½', '¾', 'to', 'or', 'salt', 'onion', ':', '&amp;', '<', '>', '"', 'plus', 'optional', '\n', '\t', '0', '99999999999', 'e', 'E', 'ü', '😀']

function junk(rand: () => number, max = 12): string {
  const n = Math.floor(rand() * max)
  let s = ''
  for (let i = 0; i < n; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)]
  return s
}

describe('fuzz: nothing throws, results stay sane', () => {
  const rand = mulberry32(20261106)
  it('ingredient lines', () => {
    for (let i = 0; i < 3000; i++) {
      const s = junk(rand)
      const p = parseIngredientLine(s)
      expect(p.confidence).toBeGreaterThanOrEqual(0)
      expect(p.confidence).toBeLessThanOrEqual(1)
      if (p.quantity !== null) expect(Number.isFinite(p.quantity)).toBe(true)
      if (p.quantityMax !== null && p.quantity !== null) expect(p.quantityMax).toBeGreaterThan(p.quantity)
      expect(parseIngredientLines(s).length).toBeGreaterThanOrEqual(1)
    }
  })
  it('numbers, keys, steps', () => {
    for (let i = 0; i < 2000; i++) {
      const s = junk(rand, 20)
      const n = parseNumber(s)
      if (n !== null) expect(Number.isFinite(n)).toBe(true)
      expect(formatQuantity(rand() * 20 - 2)).toEqual(expect.any(String))
      normalizeItemKey(s)
      splitInstructionText(s)
      for (const t of detectTimers(`${s} for ${Math.floor(rand() * 90)} minutes ${s}`)) expect(t.seconds).toBeGreaterThan(0)
    }
  })
  it('html, text and paprika bytes', async () => {
    const tags = ['<script type="application/ld+json">', '</script>', '{"@type":"Recipe"', '"name":"x"', ',', '}', '<div itemscope itemtype="http://schema.org/Recipe">', '<li itemprop="recipeIngredient">', '</div>', '<', '>', '"', "'", '=', 'x']
    for (let i = 0; i < 400; i++) {
      let html = ''
      const n = Math.floor(rand() * 14)
      for (let k = 0; k < n; k++) html += tags[Math.floor(rand() * tags.length)]
      const r = importRecipesFromHtml(html)
      expect(Array.isArray(r.recipes)).toBe(true)
      importRecipeFromText(junk(rand, 30))
      const bytes = new Uint8Array(Math.floor(rand() * 40)).map(() => Math.floor(rand() * 256))
      const p = await importPaprika(bytes)
      expect(Array.isArray(p.warnings)).toBe(true)
    }
  })

  it('survives hostile sizes without a stack overflow or a stall', () => {
    const t0 = performance.now()
    const cases = [
      '<div>'.repeat(20000),
      '<script type="application/ld+json">' + '{"a":['.repeat(20000),
      '<script type="application/ld+json">' + '['.repeat(5000) + ']'.repeat(5000) + '</script>',
      '<a ' + '"'.repeat(8000),
      '<a x="' + 'a'.repeat(100000),
    ]
    for (const html of cases) expect(importRecipesFromHtml(html).recipes).toEqual([])
    for (const line of ['1 '.repeat(20000), '('.repeat(5000), '1 1/2 - '.repeat(3000), '9'.repeat(100000) + ' g']) parseIngredientLine(line)
    expect(performance.now() - t0).toBeLessThan(3000)
  })
})
