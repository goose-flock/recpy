// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** What the Recipe screen shows, as plain values. Pure: the screen draws them. */
import type { RecipeInput } from '../../data/repo/recipe'
import type { Recipe, RecipeIngredient, RecipeStep } from '../../data/types'
import { estimateMacros } from '../../plan/macros'
import { scaleIngredients } from '../../plan/scale'
import { hostOf } from '../add/extractUrl'
import { displayAmount, type UnitsMode } from '../shared/units'
import { stepSegments, type StepIngredient, type StepSegment } from '../shared/stepSegments'
import { timerSpans } from '../../import/steps'

export const MAX_SERVINGS = 99

/** The source label above the title: the host with an arrow (a link), or PASTED / TYPED / PAPRIKA. */
export function sourceLabel(r: Pick<Recipe, 'source' | 'sourceUrl'>): { text: string; url: string | null } {
  if (r.source === 'paprika') return { text: 'PAPRIKA', url: null }
  if (r.sourceUrl) {
    const host = hostOf(r.sourceUrl).toUpperCase()
    // Only http(s) addresses become a link; any other scheme shows the label alone.
    return /^https?:\/\//i.test(r.sourceUrl) ? { text: `${host} ↗`, url: r.sourceUrl } : { text: host, url: null }
  }
  if (r.source === 'text') return { text: 'PASTED', url: null }
  if (r.source === 'manual') return { text: 'TYPED', url: null }
  return { text: 'SAVED', url: null }
}

/** Minutes for the right of the servings row: the total, else prep + cook. */
export function totalMinutes(r: Pick<Recipe, 'totalSec' | 'prepSec' | 'cookSec'>): number | null {
  const sec = r.totalSec ?? ((r.prepSec ?? 0) + (r.cookSec ?? 0) || null)
  return sec ? Math.max(1, Math.round(sec / 60)) : null
}

export interface IngredientRowModel {
  id: string
  /** A group heading to draw above this row, when the group changes. */
  heading: string | null
  amount: { text: string; unit: string; approx: boolean }
  /** "Onion, diced" */
  name: string
  /** "from 4 cups", "optional", or the raw line for an unsure parse. */
  sub: string | null
  /** An unsure parse: draw the inverted CHECK label; a tap opens Edit. */
  check: boolean
}

const upper = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)

export function ingredientRows(r: Pick<Recipe, 'servings' | 'ingredients'>, servings: number, mode: UnitsMode): IngredientRowModel[] {
  const scaled = scaleIngredients(r.ingredients, r.servings, servings)
  let group: string | null = null
  return scaled.map((i) => {
    const heading = i.group !== group ? i.group : null
    group = i.group
    const a = displayAmount({ quantity: i.scaled.quantity, quantityMax: i.scaled.quantityMax, unit: i.scaled.unit, itemKey: i.itemKey }, mode)
    const check = i.confidence < 0.6
    const parts: string[] = []
    if (check) parts.push(i.raw)
    else {
      if (a.from) parts.push(a.from)
      if (i.optional) parts.push('optional')
    }
    return {
      id: i.id,
      heading,
      amount: { text: a.text, unit: a.unit, approx: a.approx },
      name: check ? upper(i.item || i.raw) : `${upper(i.item)}${i.prep ?? i.note ? `, ${i.prep ?? i.note}` : ''}`,
      sub: parts.length ? parts.join(' · ') : null,
      check,
    }
  })
}

export const anyApprox = (rows: readonly IngredientRowModel[]): boolean => rows.some((r) => r.amount.approx)

export interface MethodRowModel {
  id: string
  n: string
  section: string | null
  segments: StepSegment[]
}

export function stepIngredientsOf(r: Pick<Recipe, 'ingredients'>): StepIngredient[] {
  return r.ingredients.map((i: RecipeIngredient) => ({ item: i.item, itemKey: i.itemKey, quantity: i.quantity, quantityMax: i.quantityMax, unit: i.unit }))
}

/** The numbered method rows: amounts the step writes are scaled and converted like the list; timers are marked. */
export function methodRows(r: Pick<Recipe, 'servings' | 'ingredients' | 'steps'>, servings: number, mode: UnitsMode): MethodRowModel[] {
  const factor = r.servings > 0 && servings > 0 ? servings / r.servings : 1
  const ings = stepIngredientsOf(r)
  let section: string | null = null
  return r.steps.map((s: RecipeStep, i) => {
    const heading = s.section !== section ? s.section : null
    section = s.section
    return { id: s.id, n: String(i + 1).padStart(2, '0'), section: heading, segments: stepSegments(s.instruction, ings, factor, mode) }
  })
}

/** "About 520 kcal · 32 g protein a serving · fair estimate", or the declared figures; null when there is no basis. */
export function macrosLine(r: Pick<Recipe, 'id' | 'title' | 'servings' | 'servingsMax' | 'ingredients' | 'nutrition'>): string | null {
  const est = estimateMacros({ id: r.id, title: r.title, servings: r.servings, servingsMax: r.servingsMax, ingredients: r.ingredients, nutrition: r.nutrition })
  const u = est.uncertainty
  if (u.confidence === 'none' || u.basis === 'none') return null
  const kcal = Math.round(est.perServing.kcal / 10) * 10
  const protein = Math.round(est.perServing.proteinG)
  const figures = `${kcal} kcal · ${protein} g protein a serving`
  if (u.basis === 'declared') return `${figures} · as the recipe says`
  return `About ${figures} · ${u.confidence === 'poor' ? 'rough' : 'fair'} estimate`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Cooked 3 times · last 12 Nov"; null for a recipe never cooked. */
export function historyLine(cookCount: number, lastCookedAt: number | null): string | null {
  if (!cookCount) return null
  const when = lastCookedAt ? ` · last ${new Date(lastCookedAt).getDate()} ${MONTHS[new Date(lastCookedAt).getMonth()]}` : ''
  return `Cooked ${cookCount} ${cookCount === 1 ? 'time' : 'times'}${when}`
}

/** "Rated 4/5 in Paprika" for an imported rating; there is no rating control. */
export function ratingLine(r: Pick<Recipe, 'rating' | 'source'>): string | null {
  return r.rating && r.source === 'paprika' ? `Rated ${r.rating}/5 in Paprika` : null
}

/** The text of a recipe for the share sheet: title, ingredients (scaled, in the units shown), steps. */
export function shareText(r: Recipe, servings: number, mode: UnitsMode): string {
  const rows = ingredientRows(r, servings, mode)
  const lines: string[] = [r.title, `Serves ${servings}`, '', 'Ingredients']
  for (const row of rows) {
    if (row.heading) lines.push(`${row.heading}:`)
    const amount = row.amount.text ? `${row.amount.approx ? '≈' : ''}${row.amount.text}${row.amount.unit ? ` ${row.amount.unit}` : ''} ` : ''
    lines.push(`${amount}${row.name.toLowerCase()}`)
  }
  lines.push('', 'Method')
  methodRows(r, servings, mode).forEach((m, i) => {
    if (m.section) lines.push(`${m.section}:`)
    lines.push(`${i + 1}. ${m.segments.map((s) => (s.kind === 'amount' ? `${s.approx ? '≈' : ''}${s.text}${s.unit ? ` ${s.unit}` : ''}` : s.text)).join('')}`)
  })
  if (r.sourceUrl) lines.push('', r.sourceUrl)
  return lines.join('\n')
}

/** A recipe as a repository input, to bring a deleted one back from the in-memory copy (Undo). */
export function recipeToInput(r: Recipe): RecipeInput {
  return {
    title: r.title, description: r.description, source: r.source, sourceUrl: r.sourceUrl, imageUrl: r.imageUrl || null, author: r.author,
    cuisine: r.cuisine, category: r.category, servings: r.servings, servingsMax: r.servingsMax, yieldLabel: r.yieldLabel,
    prepSec: r.prepSec, cookSec: r.cookSec, totalSec: r.totalSec, difficulty: r.difficulty, nutrition: r.nutrition, equipment: r.equipment,
    tags: r.tags, notes: r.notes, rating: r.rating,
    ingredients: r.ingredients.map((i) => ({ group: i.group, parsed: { raw: i.raw, quantity: i.quantity, quantityMax: i.quantityMax, unit: i.unit, item: i.item, itemKey: i.itemKey, prep: i.prep, note: i.note, optional: i.optional, package: i.package, alt: null, confidence: i.confidence } })),
    steps: r.steps.map((s) => ({ text: s.instruction, section: s.section, timers: s.timers })),
  }
}

/** The step text with its timers listed, for the Recipe's underlined "20 min" (segments mark them already). */
export const stepTimerCount = (text: string): number => timerSpans(text).length
