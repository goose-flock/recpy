// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { displayAmount, formatAmountNumber, type UnitsMode } from '../units'
import * as unitsChoice from '../unitsChoice'

const show = (quantity: number | null, unit: string | null, itemKey: string, mode: UnitsMode, quantityMax: number | null = null) =>
  displayAmount({ quantity, quantityMax, unit, itemKey }, mode)

describe('formatAmountNumber', () => {
  it('uses vulgar fractions the way a cook reads them', () => {
    expect(formatAmountNumber(1.5)).toBe('1½')
    expect(formatAmountNumber(4 / 3)).toBe('1⅓')
    expect(formatAmountNumber(0.75)).toBe('¾')
    expect(formatAmountNumber(600)).toBe('600')
    expect(formatAmountNumber(12.5)).toBe('12.5')
  })
})

describe('displayAmount: as written', () => {
  it('shows the amount as it is, with the unit in the plural', () => {
    expect(show(1.5, 'cup', 'flour', 'written')).toEqual({ text: '1½', unit: 'cups', approx: false, from: null })
    expect(show(425, 'g', 'beef', 'written')).toEqual({ text: '425', unit: 'g', approx: false, from: null })
    expect(show(2, null, 'egg', 'written')).toEqual({ text: '2', unit: '', approx: false, from: null })
  })
  it('has nothing to show without an amount', () => {
    for (const mode of ['written', 'metric', 'us'] as const) expect(show(null, 'g', 'salt', mode)).toEqual({ text: '', unit: '', approx: false, from: null })
  })
})

describe('displayAmount: metric', () => {
  it('turns a US volume of a dry food with a density into grams and says approx', () => {
    // 2 cups flour = 473 ml x 0.53 = 250.8 g, rounded to the nearest 10
    expect(show(2, 'cup', 'flour', 'metric')).toEqual({ text: '250', unit: 'g', approx: true, from: 'from 2 cups' })
  })
  it('turns a US volume of a liquid into ml, exact, never grams', () => {
    expect(show(1, 'cup', 'milk', 'metric')).toEqual({ text: '240', unit: 'ml', approx: false, from: 'from 1 cup' })
    expect(show(8, 'floz', 'cream', 'metric')).toMatchObject({ text: '240', unit: 'ml', approx: false })
  })
  it('leaves a food without a density as written', () => {
    expect(show(4, 'cup', 'baby spinach', 'metric')).toEqual({ text: '4', unit: 'cups', approx: false, from: null })
  })
  it('turns oz and lb into g, rounded to measurable sizes', () => {
    expect(show(1, 'lb', 'beef', 'metric')).toEqual({ text: '450', unit: 'g', approx: false, from: 'from 1 lb' })
    expect(show(8, 'oz', 'beef', 'metric')).toMatchObject({ text: '230', unit: 'g' })
  })
  it('keeps spoons and counts', () => {
    expect(show(2, 'tbsp', 'olive oil', 'metric')).toEqual({ text: '2', unit: 'tbsp', approx: false, from: null })
    expect(show(3, 'clove', 'garlic', 'metric')).toEqual({ text: '3', unit: 'cloves', approx: false, from: null })
    expect(show(1, 'pinch', 'salt', 'metric')).toEqual({ text: '1', unit: 'pinch', approx: false, from: null })
  })
  it('rounds g and ml in bands and switches to kg and l', () => {
    expect(show(7.4, 'g', 'x', 'metric').text).toBe('7')
    expect(show(42, 'g', 'x', 'metric').text).toBe('40')
    expect(show(43, 'g', 'x', 'metric').text).toBe('45')
    expect(show(427, 'g', 'x', 'metric').text).toBe('430')
    expect(show(995, 'g', 'x', 'metric')).toMatchObject({ text: '1', unit: 'kg' })
    expect(show(1500, 'g', 'x', 'metric')).toMatchObject({ text: '1½', unit: 'kg', from: null })
    expect(show(1230, 'ml', 'x', 'metric')).toMatchObject({ text: '1¼', unit: 'l' })
  })
  it('does not call re-tuning inside metric a conversion', () => {
    expect(show(1200, 'g', 'x', 'metric').from).toBeNull()
    expect(show(25, 'cl', 'wine', 'metric')).toEqual({ text: '250', unit: 'ml', approx: false, from: null })
  })
  it('converts both ends of a range into one unit', () => {
    expect(show(1, 'cup', 'milk', 'metric', 2)).toMatchObject({ text: '240–470', unit: 'ml' })
    expect(show(1, 'clove', 'garlic', 'metric', 2)).toMatchObject({ text: '1–2', unit: 'cloves' })
  })
})

describe('displayAmount: US', () => {
  it('turns g into lb with thirds, and remembers the written amount', () => {
    expect(show(600, 'g', 'chicken thigh', 'us')).toEqual({ text: '1⅓', unit: 'lb', approx: false, from: 'from 600 g' })
  })
  it('turns ml into cups, exact', () => {
    expect(show(400, 'ml', 'coconut milk', 'us')).toEqual({ text: '1⅔', unit: 'cups', approx: false, from: 'from 400 ml' })
  })
  it('uses oz for small masses, whole from 4', () => {
    expect(show(120, 'g', 'baby spinach', 'us')).toEqual({ text: '4', unit: 'oz', approx: false, from: 'from 120 g' })
    expect(show(60, 'g', 'butter', 'us')).toMatchObject({ text: '2', unit: 'oz' })
    expect(show(30, 'g', 'butter', 'us')).toMatchObject({ text: '1', unit: 'oz' })
  })
  it('uses spoons for small volumes', () => {
    expect(show(15, 'ml', 'milk', 'us')).toMatchObject({ text: '1', unit: 'tbsp' })
    expect(show(5, 'ml', 'milk', 'us')).toMatchObject({ text: '1', unit: 'tsp' })
    expect(show(60, 'ml', 'milk', 'us')).toMatchObject({ unit: 'cup' }) // 4 tbsp is a quarter cup
    expect(show(60, 'ml', 'milk', 'us').text).toBe('¼')
  })
  it('leaves US units, spoons and counts as they are', () => {
    expect(show(2, 'cup', 'flour', 'us')).toEqual({ text: '2', unit: 'cups', approx: false, from: null })
    expect(show(2, 'tbsp', 'sugar', 'us').from).toBeNull()
    expect(show(2, 'piece', 'egg', 'us').unit).toBe('')
  })
  it('never reports approx for a pure unit change', () => {
    for (const [q, u, k] of [[600, 'g', 'beef'], [400, 'ml', 'milk'], [1, 'lb', 'beef']] as const) expect(show(q, u, k, 'us').approx).toBe(false)
  })
})

describe('unitsChoice', () => {
  it('remembers a choice per recipe for the app run', () => {
    unitsChoice.clear()
    expect(unitsChoice.get('r1')).toBe('written')
    unitsChoice.set('r1', 'us')
    expect(unitsChoice.get('r1')).toBe('us')
    expect(unitsChoice.get('r2')).toBe('written')
    unitsChoice.set('r1', 'written')
    expect(unitsChoice.get('r1')).toBe('written')
  })
})
