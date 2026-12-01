// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { lowerFirst, shortStep } from '../shortStep'

describe('shortStep', () => {
  it('takes the first clause and cuts at a whole word, dropping a dangling preposition', () => {
    expect(shortStep('Cut the chicken into bite-size pieces. Pat dry.')).toBe('Cut the chicken')
  })
  it('puts "First, " in front with the first letter in lower case', () => {
    expect(shortStep('Cut the chicken into bite-size pieces. Pat dry.', { first: true })).toBe('First, cut the chicken')
  })
  it('stops at a comma, a semicolon or a period', () => {
    expect(shortStep('Lid on, low heat.')).toBe('Lid on')
    expect(shortStep('Stir in the spinach; season.')).toBe('Stir in the spinach')
    expect(shortStep('Stir in the spinach. Taste.')).toBe('Stir in the spinach')
  })
  it('keeps a short clause whole, even when it ends in a small word', () => {
    expect(shortStep('Stir in the spinach')).toBe('Stir in the spinach')
    expect(shortStep('Lid on, low heat.')).toBe('Lid on')
  })
  it('does not leave a lone number hanging after the cut', () => {
    expect(shortStep('Cook everything for 15 minutes.')).toBe('Cook everything')
  })
  it('does not stop at a decimal point', () => {
    expect(shortStep('Add 1.5 tbsp oil')).toBe('Add 1.5 tbsp oil')
  })
  it('cuts a long clause at the last whole word before 28 characters', () => {
    const out = shortStep('Gently fold the whipped cream through the mixture until combined')
    expect(out.length).toBeLessThanOrEqual(28)
    expect(out).toBe('Gently fold the whipped')
  })
  it('drops every dangling word at the end, not only one', () => {
    expect(shortStep('Mix the flour and the sugar together with a whisk')).toBe('Mix the flour and the sugar')
    expect(shortStep('Season the chicken with the spices and then rest it')).toBe('Season the chicken')
  })
  it('is sentence case and empty for nothing', () => {
    expect(shortStep('  whisk the eggs ')).toBe('Whisk the eggs')
    expect(shortStep('')).toBe('')
    expect(shortStep('   ')).toBe('')
  })
  it('leaves an abbreviation alone when lower-casing', () => {
    expect(lowerFirst('BBQ the chicken')).toBe('BBQ the chicken')
    expect(lowerFirst('Cut')).toBe('cut')
  })
})
