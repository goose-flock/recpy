// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Units for display: `As written · Metric · US`. Pure; no React.
 *
 * Callers pass an amount that is already scaled to the servings (`scaleIngredients` / `scaleAmount`). This module only
 * chooses the unit and rounds to measurable sizes; it never scales.
 *
 * Honest kitchen maths:
 *  - metric: oz and lb become g or kg; US volumes of a non-liquid with a known density become grams and say `approx`;
 *    US volumes of a liquid become ml or l (exact); spoons and counts stay.
 *  - us: g and kg become oz or lb; ml and l become cups, tablespoons or teaspoons (exact); counts stay.
 *  - never volume to mass for a liquid, never mass to volume, a food without a density stays as written.
 *  - `from` carries the written amount ("from 600 g") whenever the unit system changed.
 */
import { formatQuantity, VULGAR } from '../../lib/fractions'
import { friendlyMass, friendlyVolume, unitById, unitLabel, type UnitSystem } from '../../lib/units'
import { findFood } from '../../lib/foods'
import { normalizeItemKey } from '../../lib/item'
import { isLiquid } from '../../plan/shopping'

export type UnitsMode = 'written' | 'metric' | 'us'

export const UNITS_MODES: readonly UnitsMode[] = ['written', 'metric', 'us']
export const UNITS_OPTIONS: ReadonlyArray<{ value: UnitsMode; label: string }> = [
  { value: 'written', label: 'As written' },
  { value: 'metric', label: 'Metric' },
  { value: 'us', label: 'US' },
]

export interface AmountInput {
  quantity: number | null
  quantityMax: number | null
  unit: string | null
  itemKey?: string
}

export interface DisplayAmount {
  /** The number as a cook reads it: `1⅓`, `600`, `1–2`. Empty when there is no amount. */
  text: string
  /** The unit as shown: `g`, `lb`, `cups`, `cloves`. Empty for a bare count. */
  unit: string
  /** True only when a density turned a volume into a mass: draw `≈` before the figure. */
  approx: boolean
  /** The scaled written amount when the unit system changed, e.g. `from 600 g`. Otherwise null. */
  from: string | null
}

const INV_VULGAR: Record<string, string> = Object.fromEntries(Object.entries(VULGAR).map(([glyph, frac]) => [frac, glyph]))

/** `1 1/3` → `1⅓`, `3/4` → `¾`. Numbers with no vulgar glyph stay as digits. */
export function formatAmountNumber(q: number): string {
  const s = formatQuantity(q)
  return s.replace(/(\d+) (\d+\/\d+)/, (_m, w: string, f: string) => (INV_VULGAR[f] ? `${w}${INV_VULGAR[f]}` : `${w} ${f}`)).replace(/^(\d+\/\d+)$/, (_m, f: string) => INV_VULGAR[f] ?? f)
}

function numberText(a: number, b: number | null): string {
  return b !== null && b > a ? `${formatAmountNumber(a)}–${formatAmountNumber(b)}` : formatAmountNumber(a)
}

function written(a: AmountInput): { text: string; unit: string } {
  if (a.quantity === null) return { text: '', unit: '' }
  const max = a.quantityMax !== null && a.quantityMax > a.quantity ? a.quantityMax : null
  const known = unitById(a.unit)
  const unit = known ? unitLabel(a.unit, max ?? a.quantity) : a.unit ?? ''
  return { text: numberText(a.quantity, max), unit }
}

const fromText = (a: AmountInput): string => {
  const w = written(a)
  return `from ${w.unit ? `${w.text} ${w.unit}` : w.text}`
}

// ── rounding to measurable sizes ───────────────────────────────────────────────────────────────

const roundTo = (x: number, step: number): number => Math.round(x / step) * step

function nearest(q: number, candidates: number[]): number {
  let best = candidates[0]
  for (const c of candidates) if (Math.abs(c - q) < Math.abs(best - q) - 1e-9) best = c
  return best
}

/** Metric: g and ml under 10 to 1, under 100 to 5, under 1000 to 10; kg and l to 0.05. */
function roundMetric(q: number, unit: string): number {
  if (unit === 'g' || unit === 'ml') {
    const out = q < 10 ? Math.round(q) : q < 100 ? roundTo(q, 5) : roundTo(q, 10)
    return q > 0 ? Math.max(1, out) : 0
  }
  const out = roundTo(q, 0.05)
  return q > 0 ? Math.max(0.05, Math.round(out * 100) / 100) : 0
}

/** US: oz to ½ under 4, whole above; others ⅛ under 1, ¼ under 4 (plus ⅓ and ⅔ for cups and lb), whole from 4. */
function roundUs(q: number, unit: string): number {
  if (unit === 'oz') return q < 4 ? Math.max(0.5, roundTo(q, 0.5)) : Math.round(q)
  if (q >= 4) return Math.round(q)
  const thirds = unit === 'cup' || unit === 'lb'
  const base = q < 1 ? [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1] : [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4]
  const cands = thirds ? [...base, 1 / 3, 2 / 3, 4 / 3, 5 / 3, 7 / 3, 8 / 3, 10 / 3, 11 / 3] : base
  return nearest(q, cands)
}

type Out = { quantity: number; quantityMax: number | null; unit: string }

/** Round both ends of an amount in `unit` for `system`, then tidy g to kg and oz to lb when rounding crossed the line. */
function finish(q: number, qMax: number | null, unit: string, system: UnitSystem): Out {
  const rnd = (v: number, u: string) => (system === 'metric' ? roundMetric(v, u) : roundUs(v, u))
  let a = rnd(q, unit)
  let b = qMax === null ? null : rnd(qMax, unit)
  let u = unit
  if (system === 'metric' && (u === 'g' || u === 'ml') && (b ?? a) >= 1000) {
    u = u === 'g' ? 'kg' : 'l'
    a = roundMetric(a / 1000, u)
    b = b === null ? null : roundMetric(b / 1000, u)
  }
  if (system === 'us' && u === 'oz' && (b ?? a) >= 16) {
    u = 'lb'
    a = roundUs(a / 16, u)
    b = b === null ? null : roundUs(b / 16, u)
  }
  return { quantity: a, quantityMax: b !== null && b > a ? b : null, unit: u }
}

function shown(o: Out, approx: boolean, from: string | null): DisplayAmount {
  return { text: numberText(o.quantity, o.quantityMax), unit: unitLabel(o.unit, o.quantityMax ?? o.quantity), approx, from }
}

const sameSystem = (a: string | null, b: string): boolean => {
  const ua = unitById(a)
  const ub = unitById(b)
  return !!ua && !!ub && ua.system === ub.system
}

/** Pick the metric unit for an amount in g or ml, based on the larger end so a range keeps one unit. */
function metricOut(base: number, baseMax: number | null, kind: 'mass' | 'volume'): Out {
  const pick = (kind === 'mass' ? friendlyMass : friendlyVolume)(baseMax ?? base, 'metric')
  const k = pick.unit === 'kg' || pick.unit === 'l' ? 1000 : 1
  return finish(base / k, baseMax === null ? null : baseMax / k, pick.unit, 'metric')
}

/** Pick the US unit for an amount in g or ml. Tablespoons from 4 up become a quarter cup and more, as scaling does. */
function usOut(base: number, baseMax: number | null, kind: 'mass' | 'volume'): Out {
  const top = baseMax ?? base
  const pick = (kind === 'mass' ? friendlyMass : friendlyVolume)(top, 'us')
  let unit = pick.unit
  let q = pick.quantity
  if (kind === 'volume' && unit === 'tbsp' && q >= 4) {
    unit = 'cup'
    q /= 16
  }
  const per = q / top // quantity per base unit in the chosen unit
  return finish(base * per, baseMax === null ? null : baseMax * per, unit, 'us')
}

/**
 * How to show one ingredient amount in a units mode.
 * `quantity` and `quantityMax` are in `unit` (a unit id from lib/units), already scaled.
 */
export function displayAmount(ing: AmountInput, mode: UnitsMode): DisplayAmount {
  const w = written(ing)
  const asWritten: DisplayAmount = { text: w.text, unit: w.unit, approx: false, from: null }
  if (mode === 'written' || ing.quantity === null) return asWritten
  const u = unitById(ing.unit)
  if (!u) return asWritten
  const q = ing.quantity
  const qMax = ing.quantityMax !== null && ing.quantityMax > q ? ing.quantityMax : null
  const key = ing.itemKey ? normalizeItemKey(ing.itemKey) : ''
  const fromIf = (target: string): string | null => (sameSystem(ing.unit, target) ? null : fromText(ing))

  if (u.dim === 'mass') {
    if (u.id === 'mg') return asWritten
    const g = q * u.factor
    const gMax = qMax === null ? null : qMax * u.factor
    if (mode === 'metric') {
      const o = metricOut(g, gMax, 'mass')
      return shown(o, false, fromIf(o.unit))
    }
    const o = usOut(g, gMax, 'mass')
    return shown(o, false, fromIf(o.unit))
  }

  if (u.dim === 'volume') {
    const ml = q * u.factor
    const mlMax = qMax === null ? null : qMax * u.factor
    if (mode === 'us') {
      if (u.system === 'us') return asWritten // cups stay cups, spoons stay spoons
      const o = usOut(ml, mlMax, 'volume')
      return shown(o, false, fromIf(o.unit))
    }
    // metric
    if (u.system === 'metric') {
      const o = metricOut(ml, mlMax, 'volume')
      return shown(o, false, fromIf(o.unit))
    }
    if (u.id === 'tsp' || u.id === 'tbsp') return asWritten
    // cup, fl oz, pint, quart, gallon
    if (u.id === 'floz' || (key && isLiquid(key))) {
      const o = metricOut(ml, mlMax, 'volume')
      return shown(o, false, fromIf(o.unit))
    }
    const density = key ? findFood(key)?.density : undefined
    if (density) {
      const o = metricOut(ml * density, mlMax === null ? null : mlMax * density, 'mass')
      return shown(o, true, fromText(ing))
    }
    return asWritten
  }

  return asWritten // counts, lengths: never converted
}
