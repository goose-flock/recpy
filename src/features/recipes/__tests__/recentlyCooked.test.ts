// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { RecipeSummary } from '../../../data/types'
import { dayLabel, letterOf, minutesLabel, recentlyCooked, withLetters } from '../recentlyCooked'

const at = (y: number, m: number, d: number, h = 18) => new Date(y, m - 1, d, h, 0, 0).getTime()
const NOW = at(2026, 11, 20) // Fri 20 Nov 2026

const rec = (title: string, lastCookedAt: number | null): RecipeSummary =>
  ({ id: title, title, lastCookedAt, totalSec: null, prepSec: null, cookSec: null, cookCount: lastCookedAt ? 1 : 0 }) as unknown as RecipeSummary

describe('dayLabel', () => {
  it('names the weekday within the last 6 days', () => {
    expect(dayLabel(at(2026, 11, 18), NOW)).toBe('Wed')
    expect(dayLabel(at(2026, 11, 15), NOW)).toBe('Sun')
    expect(dayLabel(at(2026, 11, 14), NOW)).toBe('Sat') // exactly 6 days ago
  })
  it('today is the weekday too', () => {
    expect(dayLabel(at(2026, 11, 20, 8), NOW)).toBe('Fri')
  })
  it('older than 6 days is a date', () => {
    expect(dayLabel(at(2026, 11, 13), NOW)).toBe('13 Nov')
    expect(dayLabel(at(2026, 11, 12), NOW)).toBe('12 Nov')
  })
  it('another year carries the year', () => {
    expect(dayLabel(at(2025, 12, 31), NOW)).toBe('31 Dec 2025')
  })
  it('is by calendar day, not by 24 hours', () => {
    expect(dayLabel(at(2026, 11, 14, 0), at(2026, 11, 20, 23))).toBe('Sat')
    expect(dayLabel(at(2026, 11, 13, 23), at(2026, 11, 20, 1))).toBe('13 Nov')
  })
})

describe('recentlyCooked', () => {
  const list = [rec('Miso aubergine', at(2026, 11, 12)), rec('Never made', null), rec('Lemon pasta with peas', at(2026, 11, 17)), rec('Black bean tacos', at(2026, 11, 15)), rec('Old stew', at(2026, 10, 1))]
  it('orders newest first, leaves never-cooked out, limits to 3', () => {
    const r = recentlyCooked(list, NOW)
    expect(r.map((x) => x.recipe.title)).toEqual(['Lemon pasta with peas', 'Black bean tacos', 'Miso aubergine'])
    expect(r.map((x) => x.label)).toEqual(['Tue', 'Sun', '12 Nov'])
  })
  it('respects a different limit and an empty list', () => {
    expect(recentlyCooked(list, NOW, 1)).toHaveLength(1)
    expect(recentlyCooked([], NOW)).toEqual([])
    expect(recentlyCooked([rec('A', null)], NOW)).toEqual([])
  })
})

describe('letters', () => {
  it('gives a letter per title, # for digits and symbols', () => {
    expect(letterOf('Aubergine parmigiana')).toBe('A')
    expect(letterOf('éclair')).toBe('E')
    expect(letterOf('7-up cake')).toBe('#')
    expect(letterOf('"Quoted"')).toBe('#')
  })
  it('shows each letter once, and continues across pages', () => {
    const rows = withLetters([{ title: 'Aubergine' }, { title: 'Baked feta' }, { title: 'Black bean' }, { title: 'Chicken' }])
    expect(rows.map((r) => r.index)).toEqual(['A', 'B', '', 'C'])
    expect(withLetters([{ title: 'Chickpea' }, { title: 'Dan dan' }], 'C').map((r) => r.index)).toEqual(['', 'D'])
  })
  it('sorting is case-insensitive in the list, so a lower-case title shares its letter', () => {
    expect(withLetters([{ title: 'apple pie' }, { title: 'Apricot jam' }]).map((r) => r.index)).toEqual(['A', ''])
  })
})

describe('minutesLabel', () => {
  it('uses total, else prep + cook, else nothing', () => {
    expect(minutesLabel({ totalSec: 2100, prepSec: null, cookSec: null })).toBe('35')
    expect(minutesLabel({ totalSec: null, prepSec: 600, cookSec: 900 })).toBe('25')
    expect(minutesLabel({ totalSec: null, prepSec: null, cookSec: null })).toBeNull()
  })
})
