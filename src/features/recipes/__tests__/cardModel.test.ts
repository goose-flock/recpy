// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { cardLabel, cardMeta, coverLabel, coverTitleSize, libraryLayout } from '../cardModel'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 5, 12)

describe('the library layout', () => {
  it('is cards, except for a search and the largest text size', () => {
    expect(libraryLayout({ searching: false, fontScale: 1 })).toBe('grid')
    expect(libraryLayout({ searching: false, fontScale: 1.15 })).toBe('grid')
    expect(libraryLayout({ searching: true, fontScale: 1 })).toBe('rows')
    expect(libraryLayout({ searching: false, fontScale: 1.3 })).toBe('rows')
    expect(libraryLayout({ searching: false, fontScale: 1.2999999523162842 })).toBe('rows')
    expect(libraryLayout({ searching: false, fontScale: 2 })).toBe('rows')
  })
})

describe('a card', () => {
  it('shows the time as minutes, and says so when there is none', () => {
    expect(cardMeta({ totalSec: 2700, prepSec: null, cookSec: null, lastCookedAt: null }, NOW)).toEqual({ minutes: '45', cooked: null })
    expect(cardMeta({ totalSec: null, prepSec: 600, cookSec: 1200, lastCookedAt: null }, NOW).minutes).toBe('30')
    expect(cardMeta({ totalSec: null, prepSec: null, cookSec: null, lastCookedAt: null }, NOW).minutes).toBeNull()
  })
  it('says when it was last cooked', () => {
    expect(cardMeta({ totalSec: null, prepSec: null, cookSec: null, lastCookedAt: NOW - DAY }, NOW).cooked).toMatch(/^cooked \w{3}$/)
  })
  it('reads out title, favourite, time with its unit and last cooked', () => {
    const r = { title: 'Shakshuka', favorite: true, totalSec: 1500, prepSec: null, cookSec: null, lastCookedAt: null }
    expect(cardLabel(r, NOW)).toBe('Shakshuka, favourite, 25 minutes')
    expect(cardLabel({ ...r, favorite: false, totalSec: null }, NOW)).toBe('Shakshuka, no time set')
  })
  it('sets a cover title big when short and smaller when long', () => {
    expect(coverTitleSize('Shakshuka')).toBe(34)
    expect(coverTitleSize('Chicken coconut curry')).toBe(28)
    expect(coverTitleSize('Slow cooker honey garlic chicken thighs')).toBe(22)
    expect(coverTitleSize('A very long title for a recipe that goes on and on and on')).toBe(18)
  })
  it('labels a cover by where the recipe came from, without the link arrow', () => {
    expect(coverLabel({ source: 'manual', sourceUrl: null })).toBe('TYPED')
    expect(coverLabel({ source: 'text', sourceUrl: null })).toBe('PASTED')
    expect(coverLabel({ source: 'jsonld', sourceUrl: 'https://www.bbcgoodfood.com/recipes/pancakes' })).not.toMatch(/↗/)
  })
})
