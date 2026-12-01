// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { scaleAmount, scaleFactor, scaleIngredients } from '../scale'

const ing = (quantity: number | null, unit: string | null, quantityMax: number | null = null, itemKey?: string) => ({ quantity, quantityMax, unit, itemKey })

describe('scaleFactor', () => {
  it('is a ratio and never NaN', () => {
    expect(scaleFactor(4, 6)).toBe(1.5)
    expect(scaleFactor(0, 6)).toBe(1)
    expect(scaleFactor(4, 0)).toBe(1)
    expect(scaleFactor(NaN, 2)).toBe(1)
  })
})

describe('scaleAmount', () => {
  const cases: Array<[string, ReturnType<typeof ing>, number, string]> = [
    ['cups double', ing(1.5, 'cup'), 2, '3 cups'],
    ['cups to quarter', ing(1, 'cup'), 0.25, '1/4 cup'],
    ['cup to 3 tbsp-ish', ing(0.25, 'cup'), 0.5, '2 tbsp'],
    ['tsp x3 becomes tbsp', ing(1, 'tsp'), 3, '1 tbsp'],
    ['tbsp x4 becomes 1/4 cup', ing(1, 'tbsp'), 4, '1/4 cup'],
    ['tbsp halved to tsp', ing(1, 'tbsp'), 0.5, '1 1/2 tsp'],
    ['tsp to eighths', ing(0.5, 'tsp'), 0.5, '1/4 tsp'],
    ['g rounds to 5', ing(200, 'g'), 0.33, '65 g'],
    ['g rounds to 10 above 100', ing(250, 'g'), 1.5, '380 g'],
    ['small g whole', ing(7, 'g'), 0.5, '4 g'],
    ['kg', ing(1, 'kg'), 1.5, '1 1/2 kg'],
    ['ml', ing(500, 'ml'), 2, '1000 ml'],
    ['eggs round to whole', ing(2, null, null, 'egg'), 1.5, '3'],
    ['one egg halved stays one', ing(1, null, null, 'egg'), 0.5, '1'],
    ['plain counts to halves', ing(3, null, null, 'cucumber'), 0.5, '1 1/2'],
    ['cloves', ing(3, 'clove'), 2, '6 cloves'],
    ['pinch stays whole', ing(1, 'pinch'), 2.5, '3 pinches'],
    ['no amount', ing(null, null), 3, ''],
    ['range', ing(2, 'clove', 3), 2, '4-6 cloves'],
    ['oz', ing(8, 'oz'), 1.5, '12 oz'],
    ['lb', ing(1, 'lb'), 1.5, '1 1/2 lb'],
  ]
  for (const [name, i, f, want] of cases) it(name, () => expect(scaleAmount(i, f).display).toBe(want))

  it('flags noticeable rounding', () => {
    expect(scaleAmount(ing(1, null, null, 'egg'), 1.4).rounded).toBe(true)
    expect(scaleAmount(ing(200, 'g'), 2).rounded).toBe(false)
  })
  it('never scales an amount to zero', () => {
    expect(scaleAmount(ing(1, 'tsp'), 0.01).quantity).toBeGreaterThan(0)
    expect(scaleAmount(ing(1, 'clove'), 0.1).quantity).toBeGreaterThan(0)
  })
  it('leaves factor 1 alone', () => {
    expect(scaleAmount(ing(1.5, 'cup'), 1).display).toBe('1 1/2 cups')
    expect(scaleAmount(ing(250, 'g'), 1).display).toBe('250 g')
  })
})

describe('scaleIngredients', () => {
  it('scales a list from a yield to a target', () => {
    const out = scaleIngredients([ing(2, 'cup'), ing(1, null, null, 'egg')], 4, 8)
    expect(out.map((o) => o.scaled.display)).toEqual(['4 cups', '2'])
  })
})
