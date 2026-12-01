// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { reasonLine, reasonParts, readyBy, type ReasonInput } from '../reasonLine'

const NOW = new Date(2026, 10, 20, 17, 37, 20).getTime() // Fri 20 Nov, 17:37:20
const base: ReasonInput = { usesSoon: [], proteinG: null, totalMin: null, meatFree: false, servings: 2, householdSize: 2, lastCookedAt: NOW - 3 * 86_400_000, cookCount: 2, favorite: false }
const r = (o: Partial<ReasonInput>): ReasonInput => ({ ...base, ...o })

describe('readyBy', () => {
  it('is now plus the time, rounded up to the minute', () => {
    expect(readyBy(NOW, 35)).toBe('18:13') // 17:37:20 + 35 min = 18:12:20 -> 18:13
    expect(readyBy(new Date(2026, 10, 20, 17, 37, 0).getTime(), 35)).toBe('18:12')
  })
  it('crosses midnight', () => {
    expect(readyBy(new Date(2026, 10, 20, 23, 50, 0).getTime(), 30)).toBe('00:20')
  })
})

describe('reasonLine', () => {
  it('gives each reason its own wording', () => {
    expect(reasonParts(r({ usesSoon: ['chicken'] }), NOW, 3)).toEqual(['uses your chicken'])
    expect(reasonParts(r({ usesSoon: ['chicken', 'spinach', 'milk'] }), NOW, 3)).toEqual(['uses your chicken and spinach'])
    expect(reasonParts(r({ proteinG: 41.6 }), NOW, 3)).toEqual(['about 42 g protein'])
    expect(reasonParts(r({ totalMin: 35 }), NOW, 3)).toEqual(['ready by 18:13'])
    expect(reasonParts(r({ meatFree: true }), NOW, 3)).toEqual(['meat-free'])
    expect(reasonParts(r({ servings: 3 }), NOW, 3)).toEqual(['makes lunch tomorrow'])
    expect(reasonParts(r({ lastCookedAt: new Date(2026, 9, 3).getTime() }), NOW, 3)).toEqual(['not cooked since Oct'])
    expect(reasonParts(r({ lastCookedAt: null, cookCount: 0 }), NOW, 3)).toEqual(['not cooked yet'])
    expect(reasonParts(r({ favorite: true }), NOW, 3)).toEqual(['one of your favourites'])
  })
  it('keeps the order and lets the first ones win', () => {
    const all = r({ usesSoon: ['chicken'], proteinG: 42, totalMin: 35, meatFree: true, servings: 4, favorite: true, lastCookedAt: null, cookCount: 0 })
    expect(reasonParts(all, NOW, 8)).toEqual(['uses your chicken', 'about 42 g protein', 'ready by 18:13', 'meat-free', 'makes lunch tomorrow', 'not cooked yet', 'one of your favourites'])
    expect(reasonParts(all, NOW, 3)).toEqual(['uses your chicken', 'about 42 g protein', 'ready by 18:13'])
    expect(reasonParts(all, NOW, 2)).toEqual(['uses your chicken', 'about 42 g protein'])
  })
  it('joins with a middle dot and capitalises the first part', () => {
    expect(reasonLine(r({ usesSoon: ['chicken'], proteinG: 42, totalMin: 35 }), NOW, 3)).toBe('Uses your chicken · about 42 g protein · ready by 18:13')
    expect(reasonLine(base, NOW, 3)).toBe('')
  })
  it('only claims protein at 25 g or more', () => {
    expect(reasonParts(r({ proteinG: 24.9 }), NOW, 3)).toEqual([])
    expect(reasonParts(r({ proteinG: 25 }), NOW, 3)).toEqual(['about 25 g protein'])
  })
  it('says "not cooked since" only after 42 days, and "not cooked yet" only when never cooked', () => {
    expect(reasonParts(r({ lastCookedAt: NOW - 41 * 86_400_000 }), NOW, 3)).toEqual([])
    expect(reasonParts(r({ lastCookedAt: NOW - 42 * 86_400_000 }), NOW, 3)).toHaveLength(1)
    expect(reasonParts(r({ lastCookedAt: null, cookCount: 3 }), NOW, 3)).toEqual([])
  })
  it('never writes a score or a ranking claim', () => {
    const all = r({ usesSoon: ['chicken'], proteinG: 42, totalMin: 35, meatFree: true, servings: 4, favorite: true, lastCookedAt: null, cookCount: 0 })
    expect(reasonLine(all, NOW, 8)).not.toMatch(/score|best|match|rank|%|\/10|top pick/i)
  })
})
