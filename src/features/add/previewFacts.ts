// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** What the Add preview says about an imported recipe. Pure. */
import type { ImportedRecipe } from '../../import/types'
import { unitLabel } from '../../lib/units'
import { formatAmountNumber } from '../shared/units'

export interface PreviewFacts {
  minutes: number | null
  servings: number | null
  steps: number
  ingredients: number
  /** "600 g chicken thigh · 1 onion · ...", at most 5 lines, then `more` counts the rest. */
  firstIngredients: string[]
  more: number
  /** Lines the parser is unsure of (confidence under 0.6). */
  unsure: number
  /** "All 9 amounts found. Nothing to check." or "2 lines to check after saving." */
  checkLine: string
}

const SHOWN = 5

export function minutesOf(r: Pick<ImportedRecipe, 'totalSec' | 'prepSec' | 'cookSec'>): number | null {
  const sec = r.totalSec ?? ((r.prepSec ?? 0) + (r.cookSec ?? 0) || null)
  return sec ? Math.max(1, Math.round(sec / 60)) : null
}

function ingredientShort(i: ImportedRecipe['ingredients'][number]): string {
  const p = i.parsed
  if (p.confidence < 0.6) return p.raw.trim()
  const qty = p.quantity === null ? '' : p.quantityMax !== null && p.quantityMax > p.quantity ? `${formatAmountNumber(p.quantity)}–${formatAmountNumber(p.quantityMax)}` : formatAmountNumber(p.quantity)
  const unit = p.unit && p.unit !== 'piece' ? unitLabel(p.unit, p.quantityMax ?? p.quantity ?? 1) : ''
  return [qty, unit, p.item.toLowerCase()].filter(Boolean).join(' ')
}

export function previewFacts(r: ImportedRecipe): PreviewFacts {
  const unsure = r.ingredients.filter((i) => i.parsed.confidence < 0.6).length
  const n = r.ingredients.length
  return {
    minutes: minutesOf(r),
    servings: r.servings,
    steps: r.steps.length,
    ingredients: n,
    firstIngredients: r.ingredients.slice(0, SHOWN).map(ingredientShort),
    more: Math.max(0, n - SHOWN),
    unsure,
    checkLine: unsure === 0 ? `All ${n} amounts found. Nothing to check.` : `${unsure} ${unsure === 1 ? 'line' : 'lines'} to check after saving.`,
  }
}
