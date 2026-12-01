// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { timerSpans } from '../../../import/steps'
import { amountsWritten, stepSegments, type StepIngredient } from '../stepSegments'

const ing = (item: string, quantity: number | null, unit: string | null, itemKey = item): StepIngredient => ({ item, itemKey, quantity, quantityMax: null, unit })
const list: StepIngredient[] = [
  ing('chicken', 600, 'g'),
  ing('coconut milk', 400, 'ml'),
  ing('flour', 1, 'cup'),
  ing('olive oil', 2, 'tbsp'),
  ing('egg', 2, null),
  ing('garlic', 3, 'clove'),
  ing('pancetta', 100, 'g'),
]
const amounts = (segs: ReturnType<typeof stepSegments>) => segs.filter((s) => s.kind === 'amount').map((s) => (s.kind === 'amount' ? `${s.text} ${s.unit}${s.approx ? '≈' : ''}`.trim() : ''))
const joined = (segs: ReturnType<typeof stepSegments>) => segs.map((s) => (s.kind === 'amount' ? `[${s.text} ${s.unit}]` : s.text)).join('')

const STEP = 'Add 600 g chicken and 400 ml coconut milk. Cover and simmer.'

describe('stepSegments: amounts', () => {
  it('keeps the written amounts at the recipe yield', () => {
    expect(amounts(stepSegments(STEP, list, 1, 'written'))).toEqual(['600 g', '400 ml'])
    expect(joined(stepSegments(STEP, list, 1, 'written'))).toBe('Add [600 g] chicken and [400 ml] coconut milk. Cover and simmer.')
  })
  it('scales with the servings', () => {
    expect(amounts(stepSegments(STEP, list, 0.5, 'written'))).toEqual(['300 g', '200 ml'])
    expect(amounts(stepSegments(STEP, list, 2, 'written'))).toEqual(['1200 g', '800 ml'])
  })
  it('follows the units mode', () => {
    expect(amounts(stepSegments(STEP, list, 1, 'us'))).toEqual(['1⅓ lb', '1⅔ cups'])
    expect(amounts(stepSegments('Stir in 1 cup flour.', list, 1, 'metric'))).toEqual(['130 g≈'])
  })
  it('reads fractions, unicode fractions and ranges', () => {
    expect(amounts(stepSegments('Whisk in 1/2 cup flour', list, 2, 'written'))).toEqual(['1 cup'])
    expect(amounts(stepSegments('Whisk in 1½ cups flour', list, 1, 'written'))).toEqual(['1½ cups'])
    expect(amounts(stepSegments('Add 2-3 tbsp olive oil', list, 1, 'written'))).toEqual(['2–3 tbsp'])
    expect(amounts(stepSegments('Add 1 1/2 cups of flour', list, 1, 'written'))).toEqual(['1½ cups'])
  })
  it('scales a bare count when the ingredient follows at once and is counted in pieces', () => {
    expect(amounts(stepSegments('Beat 2 eggs with a fork.', list, 2, 'written'))).toEqual(['4'])
    expect(amounts(stepSegments('Fry 3 cloves garlic', list, 2, 'written'))).toEqual(['6 cloves'])
  })
  it('leaves other numbers alone', () => {
    expect(joined(stepSegments('Preheat the oven to 200 C.', list, 1, 'written'))).toBe('Preheat the oven to 200 C.')
    expect(joined(stepSegments('Use 2 pans and a lid.', list, 1, 'written'))).toBe('Use 2 pans and a lid.')
    expect(joined(stepSegments('Use 2 pans and a lid.', [...list, ing('pan', null, 'pan')], 1, 'written'))).toBe('Use 2 pans and a lid.')
    expect(amounts(stepSegments('Cut into 4 pieces, then add the chicken.', list, 1, 'written'))).toEqual([])
    expect(amounts(stepSegments('Fry the pancetta in the pan.', list, 1, 'written'))).toEqual([])
    expect(amounts(stepSegments('Add 600 g of something else', list, 1, 'written'))).toEqual([])
  })
  it('turns timers into timer segments, never amounts', () => {
    const segs = stepSegments('Cook 5 minutes, then simmer for 20 min.', list, 1, 'written')
    expect(segs.filter((s) => s.kind === 'timer').map((s) => s.text)).toEqual(['5 minutes', '20 min'])
    expect(amounts(segs)).toEqual([])
  })
  it('returns the text whole when nothing is found', () => {
    expect(stepSegments('Let it rest.', list, 1, 'written')).toEqual([{ kind: 'text', text: 'Let it rest.' }])
  })
  it('concatenates back to the same words when units are written and the factor is 1', () => {
    const segs = stepSegments(STEP, list, 1, 'written')
    expect(segs.map((s) => (s.kind === 'text' || s.kind === 'timer' ? s.text : '')).join('')).toBe('Add  chicken and  coconut milk. Cover and simmer.')
  })
})

describe('amountsWritten', () => {
  it('names the ingredients a step already gives an amount for', () => {
    expect(amountsWritten(STEP, list).map((i) => i.item)).toEqual(['chicken', 'coconut milk'])
    expect(amountsWritten('Add the chicken and 3 cloves garlic', list).map((i) => i.item)).toEqual(['garlic'])
    expect(amountsWritten('Let it rest 5 minutes.', list)).toEqual([])
  })
})

describe('timerSpans', () => {
  it('finds the same timers as detectTimers, with offsets', () => {
    const text = 'Simmer for 10 minutes or bake 25-30 min.'
    const spans = timerSpans(text)
    expect(spans.map((s) => s.text)).toEqual(['10 minutes', '25-30 min'])
    expect(spans.map((s) => text.slice(s.start, s.end))).toEqual(['10 minutes', '25-30 min'])
  })
  it('skips "keeps for up to 3 days" style phrases the same way', () => {
    expect(timerSpans('Keeps for up to 5 minutes').length).toBe(0)
  })
})
