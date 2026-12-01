// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import type { PantryItem } from '../../../data/types'
import { addUseUp, chipLabel, chipsOf, expiryOf, parseUseUpLine, restoreUseUp } from '../useUpChips'

const item = (o: Partial<PantryItem>): PantryItem => ({ id: 'p', name: 'chicken', itemKey: 'chicken', quantity: null, unit: null, location: 'fridge', expiresOn: null, useSoon: true, note: null, ...o })
const TODAY = '2026-11-20' // a Friday

describe('parseUseUpLine', () => {
  it('splits on commas and drops empty parts', () => {
    expect(parseUseUpLine('chicken, half a cabbage')).toEqual(['chicken', 'half a cabbage'])
    expect(parseUseUpLine(' chicken ,, , spinach,')).toEqual(['chicken', 'spinach'])
    expect(parseUseUpLine('  ')).toEqual([])
  })
})

describe('chips', () => {
  it('ends two days from today', () => {
    expect(expiryOf(TODAY)).toBe('2026-11-22')
  })
  it('names the weekday the item ends, or "till today" on the last day', () => {
    expect(chipLabel('chicken', '2026-11-22', TODAY)).toBe('chicken · till Sun')
    expect(chipLabel('chicken', '2026-11-21', TODAY)).toBe('chicken · till Sat')
    expect(chipLabel('chicken', TODAY, TODAY)).toBe('chicken · till today')
    expect(chipLabel('chicken', null, TODAY)).toBe('chicken')
  })
  it('hides expired chips and items that are not use-up', () => {
    const chips = chipsOf(
      [item({ id: 'a', expiresOn: '2026-11-22' }), item({ id: 'b', expiresOn: '2026-11-19' }), item({ id: 'c', useSoon: false, expiresOn: '2026-11-22' }), item({ id: 'd', expiresOn: TODAY, name: 'milk' })],
      TODAY,
    )
    expect(chips.map((c) => [c.id, c.label])).toEqual([['a', 'chicken · till Sun'], ['d', 'milk · till today']])
  })
})

describe('adding and undoing', () => {
  it('adds each comma part as a use-up item that ends in two days', async () => {
    const { repos } = await setup()
    const added = await addUseUp(repos, 'chicken, half a cabbage', TODAY)
    expect(added).toHaveLength(2)
    const stored = await repos.pantry.list()
    expect(stored.every((i) => i.useSoon && i.expiresOn === '2026-11-22' && i.location === 'fridge')).toBe(true)
    expect(stored.map((i) => i.name).sort()).toEqual(['cabbage', 'chicken'])
    expect(chipsOf(stored, TODAY).map((c) => c.label).sort()).toEqual(['cabbage · till Sun', 'chicken · till Sun'])
  })
  it('adds nothing for empty text', async () => {
    const { repos } = await setup()
    expect(await addUseUp(repos, ' , ', TODAY)).toEqual([])
    expect(await repos.pantry.list()).toEqual([])
  })
  it('removing a chip and undoing puts the item back as it was', async () => {
    const { repos } = await setup()
    const [chicken] = await addUseUp(repos, 'chicken', TODAY)
    await repos.pantry.remove(chicken.id)
    expect(await repos.pantry.list()).toEqual([])
    const back = await restoreUseUp(repos, chicken)
    expect(back).toMatchObject({ name: 'chicken', useSoon: true, expiresOn: '2026-11-22', location: 'fridge' })
    expect(await repos.pantry.list()).toHaveLength(1)
  })
})
