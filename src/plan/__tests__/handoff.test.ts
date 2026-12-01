// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { fitsEvent, validateMealCooked } from '@goose/flock-events'
import { buildMealCooked } from '../handoff'
import { estimateMacros } from '../macros'
import { macroRecipe } from './helpers'

describe('meal_cooked event', () => {
  const rec = macroRecipe('r1', 4, ['400 g rice', '2 tbsp olive oil'])
  const build = (eaten = 1) =>
    buildMealCooked({ sourceRef: 'recpy:cook:c1', title: 'Rice', estimate: estimateMacros(rec, eaten), recipeServings: 4, eatenAt: 5000, meal: 'dinner', issuedAt: 6000 })
  it('has the documented shape', () => {
    const e = build()
    expect(e).toMatchObject({ v: 1, type: 'recpy.meal_cooked', source: 'recpy', sourceRef: 'recpy:cook:c1', recipeId: 'r1', servingsEaten: 1, recipeServings: 4, meal: 'dinner', eatenAt: 5000 })
    expect(e.uncertainty).toMatchObject({ basis: 'ingredients', confidence: 'good' })
    expect(e.suggest).toEqual({ kcal: e.portion.kcal, kcalLow: e.uncertainty.kcalLow, kcalHigh: e.uncertainty.kcalHigh, prefill: true })
  })
  it('does not ask Nibbl to prefill an unreliable estimate', () => {
    const e = buildMealCooked({ sourceRef: 's', title: 't', estimate: estimateMacros(macroRecipe('m', 2, ['1 jar mystery', '1 jar other']), 1), recipeServings: 2, eatenAt: 1, issuedAt: 1 })
    expect(e.suggest.prefill).toBe(false)
    expect(e.uncertainty.confidence).toBe('none')
  })
  it('id depends on source, recipe and portion but not on timestamps', () => {
    expect(build().id).toBe(build().id)
    expect(build(2).id).not.toBe(build(1).id)
  })
  it('passes the kit validator and fits the event size limit', () => {
    const e = build()
    expect(validateMealCooked(e).ok).toBe(true)
    expect(fitsEvent(e)).toBe(true)
  })
})
