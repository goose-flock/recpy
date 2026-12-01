// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The text of a step as segments: plain text, amounts that follow the servings and the units mode, and
 * timers. An amount is a number (fractions, unicode, ranges) and a unit `lookupUnit` knows, followed within three words
 * (no punctuation between) by an ingredient of the recipe. A bare count with no unit ("2 eggs") counts only when the
 * ingredient follows at once and the recipe counts it in pieces. Everything else ("200 C", "5 minutes", "2 pans") stays text.
 */
import { expandVulgar, parseNumber } from '../../lib/fractions'
import { MULTI_WORD_UNITS, lookupUnit, unitById } from '../../lib/units'
import { scaleAmount } from '../../plan/scale'
import { timerSpans } from '../../import/steps'
import { displayAmount, type UnitsMode } from './units'
import { phraseAt, phrasesOf, wordsOf, type NamedIngredient } from './stepIngredients'

export type StepSegment =
  | { kind: 'text'; text: string }
  | { kind: 'amount'; text: string; unit: string; approx: boolean }
  | { kind: 'timer'; text: string }

export interface StepIngredient extends NamedIngredient {
  quantity: number | null
  quantityMax: number | null
  unit: string | null
}

const GLYPH = '½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅐⅛⅜⅝⅞⅑⅒'
const NUM = String.raw`(?:\d+\s*[${GLYPH}]|[${GLYPH}]|\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?)`
const AMOUNT_RE = new RegExp(String.raw`(?<![\w/.,])(${NUM})(?:\s*(?:-|–|—)\s*(${NUM})|\s+to\s+(${NUM}))?`, 'g')

interface Span {
  start: number
  end: number
}
interface AmountSpan extends Span {
  quantity: number
  quantityMax: number | null
  unit: string | null
  ingredient: StepIngredient
}

const numberOf = (s: string): number | null => parseNumber(expandVulgar(s).replace(/\s+/g, ' ').trim())

/** The unit starting at `at` (after optional spaces): its id and where it ends. */
function unitAt(text: string, at: number, qty: number): { id: string; end: number } | null {
  let i = at
  while (text[i] === ' ') i++
  const rest = text.slice(i)
  for (const multi of MULTI_WORD_UNITS) {
    if (rest.toLowerCase().startsWith(multi) && !/[A-Za-z]/.test(rest[multi.length] ?? '')) {
      const u = lookupUnit(multi)
      if (u) return { id: u.id, end: i + multi.length }
    }
  }
  const m = /^[A-Za-z#]+\.?/.exec(rest)
  if (!m) return null
  const word = m[0].replace(/\.$/, '')
  if (word === '#') return null
  // "200 C" is a temperature, not a cup; a step never asks for more than 20 cups
  if ((word === 'C' || word === 'c') && qty > 20) return null
  const u = lookupUnit(word)
  return u ? { id: u.id, end: i + m[0].length } : null
}

/** The ingredient named within `gap` words after `at`, with no punctuation in between. */
function ingredientAfter(text: string, at: number, ingredients: readonly StepIngredient[], gap: number): StepIngredient | null {
  const tail = text.slice(at)
  const stop = tail.search(/[,.;:!?()\n]/)
  const words = wordsOf(stop === -1 ? tail : tail.slice(0, stop))
  let best: { ing: StepIngredient; at: number; len: number } | null = null
  for (const ing of ingredients) {
    const phrases = phrasesOf(ing, ingredients)
    for (let g = 0; g <= gap; g++) {
      const len = phraseAt(words, g, phrases)
      if (len > 0) {
        if (!best || g < best.at || (g === best.at && len > best.len)) best = { ing, at: g, len }
        break
      }
    }
  }
  return best?.ing ?? null
}

function findAmounts(text: string, ingredients: readonly StepIngredient[]): AmountSpan[] {
  const out: AmountSpan[] = []
  AMOUNT_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = AMOUNT_RE.exec(text))) {
    const lo = numberOf(m[1])
    const hiRaw = m[2] ?? m[3]
    const hi = hiRaw ? numberOf(hiRaw) : null
    if (lo === null || lo <= 0) continue
    const numEnd = m.index + m[0].length
    const unit = unitAt(text, numEnd, hi ?? lo)
    let spanEnd: number
    let unitId: string | null
    let ing: StepIngredient | null
    if (unit) {
      unitId = unit.id
      spanEnd = unit.end
      ing = ingredientAfter(text, spanEnd, ingredients, 3)
    } else {
      // a bare count: "2 eggs" (the ingredient follows at once and is counted in pieces)
      unitId = null
      spanEnd = numEnd
      ing = ingredientAfter(text, numEnd, ingredients, 0)
      if (ing && !(ing.unit === null || ing.unit === 'piece')) ing = null
    }
    if (!ing) continue
    if (unitId && !unitById(unitId)) continue
    out.push({ start: m.index, end: spanEnd, quantity: lo, quantityMax: hi !== null && hi > lo ? hi : null, unit: unitId, ingredient: ing })
    AMOUNT_RE.lastIndex = spanEnd
  }
  return out
}

const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end

/**
 * Split a step into segments. `factor` is the servings ratio (cooking servings ÷ the recipe's), `mode` the units choice.
 * Amounts are scaled like the ingredient list (`scaleAmount`) and then shown by `displayAmount`.
 */
export function stepSegments(instruction: string, ingredients: readonly StepIngredient[], factor: number, mode: UnitsMode): StepSegment[] {
  const timers = timerSpans(instruction)
  const amounts = findAmounts(instruction, ingredients).filter((a) => !timers.some((t) => overlaps(a, t)))
  type Item = { start: number; end: number; seg: StepSegment }
  const items: Item[] = [
    ...timers.map((t): Item => ({ start: t.start, end: t.end, seg: { kind: 'timer', text: t.text } })),
    ...amounts.map((a): Item => {
      const scaled = scaleAmount({ quantity: a.quantity, quantityMax: a.quantityMax, unit: a.unit, itemKey: a.ingredient.itemKey }, factor)
      const shown = displayAmount({ quantity: scaled.quantity, quantityMax: scaled.quantityMax, unit: scaled.unit, itemKey: a.ingredient.itemKey }, mode)
      return { start: a.start, end: a.end, seg: { kind: 'amount', text: shown.text, unit: shown.unit, approx: shown.approx } }
    }),
  ].sort((x, y) => x.start - y.start)
  const out: StepSegment[] = []
  let at = 0
  for (const it of items) {
    if (it.start < at) continue
    if (it.start > at) out.push({ kind: 'text', text: instruction.slice(at, it.start) })
    out.push(it.seg)
    at = it.end
  }
  if (at < instruction.length) out.push({ kind: 'text', text: instruction.slice(at) })
  return out.length ? out : [{ kind: 'text', text: instruction }]
}

/** The ingredients this step already gives an amount for (so "Uses" lists only the others). */
export function amountsWritten<T extends StepIngredient>(instruction: string, ingredients: readonly T[]): T[] {
  const timers = timerSpans(instruction)
  const hit = new Set<StepIngredient>()
  for (const a of findAmounts(instruction, ingredients)) if (!timers.some((t) => overlaps(a, t))) hit.add(a.ingredient)
  return ingredients.filter((i) => hit.has(i))
}
