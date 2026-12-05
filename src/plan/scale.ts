// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Servings scaling with kitchen rounding.
 *
 * Amounts are numbers (parsed once), rounded to what a measuring spoon or scale can
 * do. Declared nutrition is per serving, so it does not scale at all.
 */
import { formatQuantityPretty } from '../lib/fractions'
import { unitById, unitLabel } from '../lib/units'

export interface ScalableIngredient {
  quantity: number | null
  quantityMax: number | null
  unit: string | null
  itemKey?: string
}

export interface ScaledAmount {
  quantity: number | null
  quantityMax: number | null
  unit: string | null
  /** "1 1/2 cups", "2-3 cloves", "" for no amount. */
  display: string
  /** True when rounding moved the amount noticeably (eggs can't be halved). */
  rounded: boolean
}

export function scaleFactor(fromServings: number, toServings: number): number {
  if (!(fromServings > 0) || !(toServings > 0)) return 1
  return toServings / fromServings
}

const INDIVISIBLE = new Set(['egg', 'egg yolk', 'egg white', 'onion', 'red onion', 'lemon', 'lime', 'avocado', 'banana', 'chicken breast', 'chicken thigh', 'salmon', 'bay leaf', 'potato', 'bell pepper', 'tomato', 'apple'])

function roundTo(x: number, step: number): number {
  return Math.round(x / step) * step
}

/** Move a US volume to the unit a cook would reach for: 3 tsp -> 1 tbsp, 4 tbsp -> 1/4 cup, 1/8 cup -> 2 tbsp. */
function retuneVolume(q: number, unit: string): { q: number; unit: string } {
  if (unit === 'tsp' && q >= 3) return retuneVolume(q / 3, 'tbsp')
  if (unit === 'tbsp' && q >= 4) return retuneVolume(q / 16, 'cup')
  if (unit === 'tbsp' && q < 1) return { q: q * 3, unit: 'tsp' }
  if (unit === 'cup' && q < 0.25) return retuneVolume(q * 16, 'tbsp')
  return { q, unit }
}

function roundForUnit(q: number, unit: string | null, itemKey?: string): { q: number; rounded: boolean } {
  const u = unitById(unit)
  let out: number
  if (unit === 'g' || unit === 'ml') out = q < 10 ? Math.max(1, Math.round(q)) : q < 100 ? roundTo(q, 5) : q < 1000 ? roundTo(q, 10) : roundTo(q, 50)
  else if (unit === 'kg' || unit === 'l') out = roundTo(q, 0.05)
  else if (unit === 'mg') out = Math.max(1, Math.round(q))
  else if (unit === 'tsp') out = q < 1 ? roundTo(q, 0.125) : roundTo(q, 0.25)
  else if (unit === 'tbsp') out = q < 2 ? roundTo(q, 0.25) : roundTo(q, 0.5)
  else if (unit === 'cup') out = q < 1 ? roundTo(q, 0.125) : roundTo(q, 0.25)
  else if (unit === 'oz') out = q < 4 ? roundTo(q, 0.25) : roundTo(q, 0.5)
  else if (unit === 'lb') out = roundTo(q, 0.125)
  else if (unit === 'floz' || unit === 'pint' || unit === 'quart' || unit === 'gallon') out = roundTo(q, 0.25)
  else if (!u || u.dim === 'count') {
    const whole = (!unit || unit === 'piece') && itemKey !== undefined && INDIVISIBLE.has(itemKey)
    out = whole ? Math.max(1, Math.round(q)) : q < 1 ? roundTo(q, 0.25) : roundTo(q, 0.5)
    if (unit === 'pinch' || unit === 'dash' || unit === 'handful' || unit === 'knob') out = Math.max(1, Math.round(q))
  } else out = Math.round(q * 100) / 100
  if (out <= 0) out = q > 0 ? (u?.dim === 'count' ? 1 : roundTo(q, 0.125) || 0.125) : 0
  return { q: out, rounded: q > 0 && Math.abs(out - q) / q > 0.12 }
}

export function scaleAmount(ing: ScalableIngredient, factor: number): ScaledAmount {
  if (ing.quantity === null) return { quantity: null, quantityMax: null, unit: ing.unit, display: '', rounded: false }
  let q = ing.quantity * factor
  let qMax = ing.quantityMax === null ? null : ing.quantityMax * factor
  let unit = ing.unit
  if (unit && factor !== 1 && ['tsp', 'tbsp', 'cup'].includes(unit)) {
    const t = retuneVolume(qMax ?? q, unit)
    if (t.unit !== unit) {
      const k = t.q / (qMax ?? q)
      q *= k
      if (qMax !== null) qMax *= k
      unit = t.unit
    }
  }
  const a = roundForUnit(q, unit, ing.itemKey)
  const b = qMax === null ? null : roundForUnit(qMax, unit, ing.itemKey)
  const quantityMax = b && b.q > a.q ? b.q : null
  const label = unitLabel(unit, quantityMax ?? a.q)
  const num = quantityMax ? `${formatQuantityPretty(a.q)}-${formatQuantityPretty(quantityMax)}` : formatQuantityPretty(a.q)
  return { quantity: a.q, quantityMax, unit, display: label ? `${num} ${label}` : num, rounded: a.rounded || !!b?.rounded }
}

export function scaleIngredients<T extends ScalableIngredient>(list: T[], fromServings: number, toServings: number): Array<T & { scaled: ScaledAmount }> {
  const f = scaleFactor(fromServings, toServings)
  return list.map((i) => ({ ...i, scaled: scaleAmount(i, f) }))
}
