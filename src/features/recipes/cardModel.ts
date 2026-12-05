// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** What a recipe card in the Recipes grid shows, as plain values. Pure: the card draws them. */
import type { RecipeSummary } from '../../data/types'
import { sourceLabel } from '../recipe/recipeModel'
import { dayLabel, minutesLabel } from './recentlyCooked'

/** Phones at this font scale or above get the row layout: two cards across would leave a title a word per line. */
export const ROW_FONT_SCALE = 1.3 // Android reports 1.3 as 1.2999999523, so the check allows a hair under

/** Cards in a grid, or rows: rows for a search (results are read, not browsed) and for the largest text. */
export function libraryLayout(o: { searching: boolean; fontScale: number }): 'grid' | 'rows' {
  return o.searching || o.fontScale >= ROW_FONT_SCALE - 0.01 ? 'rows' : 'grid'
}

/** The type-only cover's title size: short titles are set big, a long one steps down so it still fits the square. */
export function coverTitleSize(title: string): number {
  const n = title.trim().length
  return n <= 14 ? 34 : n <= 28 ? 28 : n <= 44 ? 22 : 18
}

/** The small word above a cover's title: where the recipe came from (TYPED, PASTED, PAPRIKA, or the site). */
export function coverLabel(r: Pick<RecipeSummary, 'source' | 'sourceUrl'>): string {
  return sourceLabel(r).text.replace(/\s*↗$/, '')
}

export interface CardMeta {
  /** Minutes as a figure ("45"), or null when the recipe has no time. */
  minutes: string | null
  /** "cooked Sat", or null when it was never cooked. */
  cooked: string | null
}

export function cardMeta(r: Pick<RecipeSummary, 'totalSec' | 'prepSec' | 'cookSec' | 'lastCookedAt'>, now: number): CardMeta {
  return { minutes: minutesLabel(r), cooked: r.lastCookedAt ? `cooked ${dayLabel(r.lastCookedAt, now)}` : null }
}

/** The card's screen-reader sentence: title, favourite, time with its unit, when it was last cooked. */
export function cardLabel(r: Pick<RecipeSummary, 'title' | 'favorite' | 'totalSec' | 'prepSec' | 'cookSec' | 'lastCookedAt'>, now: number): string {
  const m = cardMeta(r, now)
  return [r.title, r.favorite ? 'favourite' : null, m.minutes ? `${m.minutes} minutes` : 'no time set', m.cooked].filter(Boolean).join(', ')
}
