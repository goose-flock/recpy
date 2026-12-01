// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { ingredientsForStep, stepNames, wordsOf } from '../stepIngredients'

const ing = (item: string, itemKey = item) => ({ item, itemKey })

describe('stepNames', () => {
  it('is case and plural tolerant', () => {
    expect(stepNames('Dice the Onions finely.', ing('onion'))).toBe(true)
    expect(stepNames('Add the tomatoes', ing('tomato'))).toBe(true)
    expect(stepNames('Add one tomato', ing('tomatoes', 'tomato'))).toBe(true)
    expect(stepNames('Tear the basil leaves', ing('basil leaf', 'basil leaf'))).toBe(true)
  })
  it('matches whole words only: no "pan" in "pancetta"', () => {
    expect(stepNames('Fry the pancetta until crisp', ing('pan'))).toBe(false)
    expect(stepNames('Fry in a pan', ing('pan'))).toBe(true)
  })
  it('matches multi-word items as a phrase', () => {
    expect(stepNames('Heat the olive oil in a pot', ing('olive oil'))).toBe(true)
    expect(stepNames('Heat the oil in a pot', ing('olive oil'))).toBe(false)
    expect(stepNames('Add the olive and the oil', ing('olive oil'))).toBe(false)
    expect(stepNames('Stir in the coconut milk', ing('coconut milk'))).toBe(true)
    expect(stepNames('Stir in the milk', ing('coconut milk'))).toBe(false)
  })
  it('matches the item key when the display name differs', () => {
    expect(stepNames('Add the chicken thighs', ing('Chicken thighs, boneless', 'chicken thigh'))).toBe(true)
  })
  it('sees punctuation and apostrophes as word breaks', () => {
    expect(wordsOf("Add the garlic, onion; and egg.")).toEqual(['add', 'the', 'garlic', 'onion', 'and', 'egg'])
  })
})

describe('ingredientsForStep: names by their head noun', () => {
  const list = [ing('cherry tomatoes', 'cherry tomato'), ing('garlic'), ing('fresh burrata', 'burrata'), ing('bell pepper'), ing('black pepper'), ing('baking powder')]
  const names = (text: string) => ingredientsForStep(text, list).map((i) => i.item)
  it('finds "tomatoes" for cherry tomatoes and "burrata" for a two-word name', () => {
    expect(names('Add tomatoes and garlic and cook 5 more min.')).toEqual(['cherry tomatoes', 'garlic'])
    expect(names('Tear burrata over the top.')).toEqual(['fresh burrata'])
  })
  it('never guesses when two ingredients share the last word or the word is generic', () => {
    expect(names('Add pepper.')).toEqual([])
    expect(names('Add powder.')).toEqual([])
  })
})

describe('ingredientsForStep', () => {
  const list = [ing('onion'), ing('garlic'), ing('olive oil'), ing('chicken'), ing('salt'), ing('pepper'), ing('thyme'), ing('lemon')]
  it('lists the named ones in the recipe order', () => {
    expect(ingredientsForStep('Add the garlic and the onion, then the olive oil.', list).map((i) => i.item)).toEqual(['onion', 'garlic', 'olive oil'])
  })
  it('caps the list at 6 by default and at any cap given', () => {
    const text = 'onion garlic olive oil chicken salt pepper thyme lemon'
    expect(ingredientsForStep(text, list)).toHaveLength(6)
    expect(ingredientsForStep(text, list, 2).map((i) => i.item)).toEqual(['onion', 'garlic'])
  })
  it('is empty when the step names nothing', () => {
    expect(ingredientsForStep('Let it rest.', list)).toEqual([])
  })
  it('a shorter name the cook writes ("chicken" for "chicken thigh") counts when no other ingredient starts the same way', () => {
    const list = [ing('chicken thigh'), ing('red onion'), ing('red pepper'), ing('coconut milk')]
    expect(ingredientsForStep('Cut 600 g chicken into pieces', list)).toEqual([list[0]])
    expect(ingredientsForStep('Add the red', list)).toEqual([])
    expect(ingredientsForStep('Add the coconut', list)).toEqual([list[3]])
    expect(stepNames('Cut the chicken', list[0])).toBe(false)
  })
})
