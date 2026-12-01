// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { estimateMacros } from '../macros'
import { macroRecipe } from './helpers'

describe('declared nutrition', () => {
  const decl = { kcal: 600, proteinG: 40, carbG: 50, fatG: 25, fiberG: null, sugarG: null, sodiumMg: null, servingSize: null }
  it('passes the declared numbers through with a +-15% range', () => {
    const e = estimateMacros(macroRecipe('x', 4, ['1 cup rice'], decl))
    expect(e.perServing).toEqual({ kcal: 600, proteinG: 40, carbG: 50, fatG: 25 })
    expect(e.uncertainty).toMatchObject({ basis: 'declared', confidence: 'good', relativeError: 0.15, kcalLow: 510, kcalHigh: 690, coverage: 1 })
  })
  it('scales to the portion eaten', () => {
    const e = estimateMacros(macroRecipe('x', 4, [], decl), 1.5)
    expect(e.portion.kcal).toBe(900)
    expect(e.uncertainty.kcalHigh).toBe(1035)
    expect(e.perServing.kcal).toBe(600)
  })
  it('widens the range when the numbers do not add up', () => {
    const e = estimateMacros(macroRecipe('x', 4, [], { ...decl, kcal: 200 }))
    expect(e.uncertainty.relativeError).toBe(0.3)
    expect(e.uncertainty.confidence).toBe('fair')
    expect(e.uncertainty.notes.join(' ')).toMatch(/do not add up/)
  })
  it('keeps calories-only declarations', () => {
    const e = estimateMacros(macroRecipe('x', 2, [], { ...decl, proteinG: null, carbG: null, fatG: null }))
    expect(e.perServing.kcal).toBe(600)
    expect(e.uncertainty.notes.join(' ')).toMatch(/without all three macros/)
  })
})

describe('estimate from ingredients', () => {
  it('sums a simple recipe', () => {
    // 400 g rice (365/100g) + 2 tbsp olive oil -> per 4 servings
    const e = estimateMacros(macroRecipe('rice', 4, ['400 g rice', '2 tbsp olive oil', 'salt']))
    // rice 1460 kcal + oil ~ 27 g * 8.84 = 238 -> 1698 / 4 = 424
    expect(e.perServing.kcal).toBeGreaterThan(400)
    expect(e.perServing.kcal).toBeLessThan(450)
    expect(e.uncertainty.basis).toBe('ingredients')
    expect(e.uncertainty.coverage).toBe(1)
    expect(e.uncertainty.relativeError).toBeCloseTo(0.2)
    expect(e.uncertainty.confidence).toBe('good')
  })
  it('uses counts, volumes and mass through the bridge', () => {
    const e = estimateMacros(macroRecipe('omelette', 1, ['3 eggs', '1 tbsp butter', '30 g cheddar']))
    // 150 g egg (143) 214 + butter 14.2*.911=13 g *7.17 = 93 + cheddar 121 = ~428
    expect(e.perServing.kcal).toBeGreaterThan(400)
    expect(e.perServing.kcal).toBeLessThan(460)
    expect(e.perServing.proteinG).toBeGreaterThan(25)
  })
  it('counts cans by their package size', () => {
    const e = estimateMacros(macroRecipe('c', 2, ['2 x 400g cans chopped tomatoes']))
    // 800 g canned tomato at 21 kcal / 100 g = 168 kcal, 84 per serving
    expect(e.perServing.kcal).toBe(84)
    expect(e.uncertainty.coverage).toBe(1)
  })
  it('says what it could not price and widens the range', () => {
    const e = estimateMacros(macroRecipe('mix', 2, ['200 g rice', '1 jar mystery sauce', '2 handfuls unobtainium']))
    expect(e.uncertainty.coverage).toBeCloseTo(1 / 3, 1)
    expect(e.uncertainty.unmatched).toEqual(['mystery sauce', 'unobtainium'])
    expect(e.uncertainty.relativeError).toBeGreaterThan(0.5)
    expect(e.uncertainty.confidence).toBe('none')
  })
  it('a range of servings widens the estimate and the note says so', () => {
    const exact = estimateMacros(macroRecipe('a', 4, ['400 g rice']))
    const loose = estimateMacros(macroRecipe('a', 4, ['400 g rice'], null, 6))
    expect(loose.uncertainty.relativeError).toBeGreaterThan(exact.uncertainty.relativeError)
    expect(loose.perServing.kcal).toBeLessThan(exact.perServing.kcal)
    expect(loose.uncertainty.notes.join(' ')).toMatch(/Serves 4-6/)
  })
  it('does not count optional ingredients', () => {
    const a = estimateMacros(macroRecipe('a', 1, ['100 g rice', '100 g almonds (optional)']))
    const b = estimateMacros(macroRecipe('a', 1, ['100 g rice']))
    expect(a.perServing.kcal).toBe(b.perServing.kcal)
  })
  it('flags oil with no amount instead of guessing', () => {
    const e = estimateMacros(macroRecipe('a', 1, ['100 g rice', 'olive oil, for frying']))
    expect(e.uncertainty.notes.join(' ')).toMatch(/no amount/)
  })
  it('an empty recipe has no estimate', () => {
    const e = estimateMacros(macroRecipe('a', 2, []))
    expect(e.uncertainty.confidence).toBe('none')
    expect(e.perServing.kcal).toBe(0)
  })
  it('no yield means one serving, with a note', () => {
    const e = estimateMacros(macroRecipe('a', 0, ['100 g rice']))
    expect(e.perServing.kcal).toBe(365)
    expect(e.uncertainty.notes.join(' ')).toMatch(/no yield/)
  })
  it('the range is symmetric around the portion', () => {
    const e = estimateMacros(macroRecipe('a', 2, ['300 g rice']), 1)
    const mid = (e.uncertainty.kcalLow + e.uncertainty.kcalHigh) / 2
    expect(Math.abs(mid - e.portion.kcal)).toBeLessThanOrEqual(1)
  })
  it('always carries the honesty note', () => {
    expect(estimateMacros(macroRecipe('a', 2, ['300 g rice'])).uncertainty.notes.join(' ')).toMatch(/approximate/)
  })
})
