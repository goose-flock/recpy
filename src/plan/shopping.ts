// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Shopping-list projection: planned meals -> one merged, scaled, aisle-grouped list.
 *
 * Pure. The planner and the cook screen never edit the list; the list is always
 * recomputed from the plan (and the user's ticks are carried over by lineKey in the
 * repository), so there is no second copy of the data to keep in step.
 */
import { cleanIngredientName } from '../lib/ingredientName'
import { normalizeItemKey } from '../lib/item'
import { aisleFor, findFood, isStaple, AISLE_ORDER, type Aisle } from '../lib/foods'
import { toGrams, fromGrams } from '../lib/bridge'
import { formatQuantityPretty } from '../lib/fractions'
import { friendlyMass, friendlyVolume, unitById, unitLabel, type UnitSystem } from '../lib/units'

export interface PlannedIngredient {
  quantity: number | null
  quantityMax: number | null
  unit: string | null
  item: string
  itemKey: string
  optional: boolean
  note?: string | null
  /** How it is prepared ("finely chopped"): a note on the line, never part of the name. */
  prep?: string | null
  /** The line as written; used to keep an unparsed ingredient on the list. */
  raw?: string
}

export interface PlannedRecipe {
  id: string
  title: string
  /** The yield the ingredient amounts are written for. */
  servings: number
  ingredients: PlannedIngredient[]
}

export interface PlannedMeal {
  entryId?: string
  day?: string
  servings: number
  recipe: PlannedRecipe | null
}

export interface PantryStock {
  itemKey: string
  quantity: number | null
  unit: string | null
  expiresOn?: string | null
}

export interface ShoppingOptions {
  unitSystem?: UnitSystem
  /** Leave off salt, water, ice and small amounts of cooking oil. Default true. */
  assumeStaples?: boolean
  /** 'flag': optional-only items appear marked optional. 'skip': never. 'include': count them. Default 'flag'. */
  optional?: 'flag' | 'skip' | 'include'
  /** Subtract what the pantry has. Default true when pantry is given. */
  usePantry?: boolean
  /** A pantry item with no amount ("have some milk") covers the whole need. Default true. */
  quantitylessPantryCovers?: boolean
  /** Today as YYYY-MM-DD; pantry items expired before it do not count. */
  today?: string
  aisleOverrides?: Record<string, { aisle: Aisle; shelf?: string }>
}

export interface ShoppingLine {
  /** Stable across regenerations: itemKey plus the family of the merged input (mass, volume, the count unit, or mixed). The key ticks are carried over by. */
  lineKey: string
  itemKey: string
  name: string
  quantity: number | null
  unit: string | null
  /** "500 g", "2 cans", "1 1/2 cups", "" when no amount. */
  display: string
  aisle: Aisle
  shelf: string | null
  optional: boolean
  recipes: Array<{ recipeId: string; title: string }>
  notes: string[]
  /** True when amounts of different units were merged using density or piece weights. */
  approximate: boolean
}

export interface CoveredLine {
  itemKey: string
  name: string
  reason: 'pantry' | 'pantry-unknown-amount' | 'staple'
  needed: string
}

export interface ShoppingProjection {
  items: ShoppingLine[]
  covered: CoveredLine[]
  unitSystem: UnitSystem
  recipeCount: number
  mealCount: number
  warnings: string[]
}

interface Contribution {
  itemKey: string
  name: string
  quantity: number | null
  unit: string | null
  grams: number | null
  optional: boolean
  note: string | null
  prep: string | null
  recipe: { recipeId: string; title: string }
}

const DRIED_HERB_RE = /^(coriander|cilantro|basil|oregano|thyme|rosemary|sage|parsley|dill|mint|tarragon|chives|marjoram|ginger|chili pepper)$/

const capitalize = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)

// buy garlic by the head, not the clove
const PURCHASE_RULES: Record<string, { from: string; to: string; per: number }> = {
  garlic: { from: 'clove', to: 'head', per: 10 },
}

function niceCeil(unit: string, q: number, system: UnitSystem): number {
  const u = unitById(unit)
  if (!u) return Math.ceil(q)
  if (u.dim === 'count') return Math.ceil(q - 1e-9)
  if (unit === 'g') return q < 50 ? Math.ceil(q / 5) * 5 : q < 500 ? Math.ceil(q / 10) * 10 : Math.ceil(q / 25) * 25
  if (unit === 'kg') return Math.ceil(q * 20 - 1e-9) / 20
  if (unit === 'ml') return q < 50 ? Math.ceil(q / 5) * 5 : q < 500 ? Math.ceil(q / 10) * 10 : Math.ceil(q / 25) * 25
  if (unit === 'l') return Math.ceil(q * 20 - 1e-9) / 20
  if (unit === 'oz') return Math.ceil(q - 1e-9)
  if (unit === 'lb') return Math.ceil(q * 4 - 1e-9) / 4
  if (unit === 'cup') return Math.ceil(q * 4 - 1e-9) / 4
  if (unit === 'tbsp') return Math.ceil(q * 2 - 1e-9) / 2
  if (unit === 'tsp') return Math.ceil(q * 4 - 1e-9) / 4
  if (unit === 'gallon') return Math.ceil(q * 4 - 1e-9) / 4
  void system
  return Math.round(q * 100) / 100
}

export function displayAmount(quantity: number | null, unit: string | null): string {
  if (quantity === null) return ''
  const q = formatQuantityPretty(quantity)
  const label = unitLabel(unit, quantity)
  return label ? `${q} ${label}` : q
}

function pickName(cs: Contribution[]): string {
  const counts = new Map<string, number>()
  for (const c of cs) counts.set(c.name, (counts.get(c.name) ?? 0) + 1)
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]
  return capitalize(best[0])
}

const LIQUID_RE = /\b(milk|cream|yogurt|stock|broth|juice|syrup|honey|water|sauce|oil|vinegar|wine|beer|extract|coffee|puree|paste)\b/
/** Bought and measured by volume: milk, oil, stock. Everything else is bought by weight or count. */
export function isLiquid(itemKey: string): boolean {
  const f = findFood(itemKey)
  if (/\b(cheese|butter)\b/.test(itemKey) && f?.shelf !== 'oils') return false
  return f?.shelf === 'oils' || f?.shelf === 'sauces' || f?.aisle === 'Beverages' || LIQUID_RE.test(itemKey)
}

function smallOilOrSeasoning(itemKey: string, grams: number | null, quantity: number | null, unit: string | null): boolean {
  if (quantity === null) return true
  if (!['olive oil', 'vegetable oil'].includes(itemKey)) return true
  if (grams !== null) return grams <= 60
  return ['tsp', 'tbsp', 'dash', 'pinch', 'drop'].includes(unit ?? '')
}

export function projectShoppingList(meals: PlannedMeal[], pantry: PantryStock[] = [], opts: ShoppingOptions = {}): ShoppingProjection {
  const system: UnitSystem = opts.unitSystem ?? 'metric'
  const assumeStaples = opts.assumeStaples ?? true
  const optionalMode = opts.optional ?? 'flag'
  const usePantry = opts.usePantry ?? true
  const warnings: string[] = []
  const contributions: Contribution[] = []
  const recipeIds = new Set<string>()
  let mealCount = 0

  for (const meal of meals) {
    const r = meal.recipe
    if (!r) continue
    mealCount++
    recipeIds.add(r.id)
    const factor = r.servings > 0 ? meal.servings / r.servings : 1
    if (!(r.servings > 0)) warnings.push(`"${r.title}" has no yield, amounts are not scaled`)
    for (const ing of r.ingredients) {
      // an unparsed line is kept as written instead of silently dropped
      const rawLine = !ing.itemKey ? (ing.raw ?? '').trim() : ''
      if (!ing.itemKey && !rawLine) continue
      // the name as the list shows it: no size words, no prep words, no stray brackets; "cloves garlic" is garlic by the clove
      const tidy = ing.itemKey ? cleanIngredientName(ing.item || '') : { name: '', prep: null, unit: null }
      let itemKey0 = ing.itemKey || `raw ${rawLine.toLowerCase()}`
      if (tidy.name) {
        const k = normalizeItemKey(tidy.name)
        if (k) itemKey0 = ing.itemKey.startsWith('canned ') && !k.startsWith('canned ') ? `canned ${k}` : k
      }
      const unitIn = ing.unit ?? (ing.quantity !== null ? tidy.unit : null)
      // a bare "oz" on a liquid ("8 oz milk") is a fluid ounce
      const unit0 = unitIn === 'oz' && ing.itemKey && isLiquid(itemKey0) ? 'floz' : unitIn
      const base = ing.quantityMax ?? ing.quantity
      const quantity = base === null ? null : base * factor
      contributions.push({
        itemKey: itemKey0, name: tidy.name || ing.item || rawLine || ing.itemKey, quantity, unit: unit0,
        grams: quantity === null ? null : toGrams(itemKey0, quantity, unit0),
        optional: ing.optional, note: ing.note ?? null, prep: [ing.prep, tidy.prep].filter(Boolean).join(', ') || null, recipe: { recipeId: r.id, title: r.title },
      })
    }
  }

  const byKey = new Map<string, Contribution[]>()
  for (const c of contributions) byKey.set(c.itemKey, [...(byKey.get(c.itemKey) ?? []), c])

  const items: ShoppingLine[] = []
  const covered: CoveredLine[] = []

  for (const [itemKey, all] of byKey) {
    let cs = all
    if (optionalMode === 'skip') cs = cs.filter((c) => !c.optional)
    if (cs.length === 0) continue
    const required = cs.filter((c) => !c.optional)
    const onlyOptional = required.length === 0
    if (!onlyOptional && optionalMode === 'flag') cs = required
    const name = pickName(cs)
    const recipes = [...new Map(cs.map((c) => [c.recipe.recipeId, c.recipe])).values()]
    const notes = [...new Set(cs.map((c) => c.note).filter((n): n is string => !!n && /taste|serv|garnish/i.test(n) === false))]
    const preps = [...new Set(cs.flatMap((c) => (c.prep ?? '').split(/,\s*/)).filter(Boolean))]
    notes.unshift(...(preps.length ? [preps.join(', ')] : []))

    // staples
    if (assumeStaples && isStaple(name)) {
      const total = cs.reduce((s, c) => s + (c.grams ?? 0), 0)
      const anyBig = cs.some((c) => !smallOilOrSeasoning(itemKey, c.grams, c.quantity, c.unit))
      const always = ['salt', 'pepper', 'water', 'ice'].includes(itemKey)
      if (always || (!anyBig && (total <= 100 || cs.every((c) => c.quantity === null)))) {
        covered.push({ itemKey, name, reason: 'staple', needed: '' })
        continue
      }
    }

    // choose the families to merge
    const measured = cs.filter((c) => c.quantity !== null)
    type Family = { key: string; unit: string | null; cs: Contribution[] }
    const families = new Map<string, Family>()
    const familyOf = (c: Contribution): string => {
      const u = unitById(c.unit)
      if (u?.dim === 'mass') return 'mass'
      if (u?.dim === 'volume') return 'volume'
      return `count:${c.unit ?? 'piece'}`
    }
    const allBridgeable = measured.length > 1 && measured.every((c) => c.grams !== null) && new Set(measured.map(familyOf)).size > 1
    const lines: Array<{ quantity: number | null; unit: string | null; cs: Contribution[]; grams: number | null }> = []

    if (allBridgeable) {
      // one line: the family that contributes the most mass decides the unit
      const gramsByFamily = new Map<string, number>()
      for (const c of measured) gramsByFamily.set(familyOf(c), (gramsByFamily.get(familyOf(c)) ?? 0) + (c.grams ?? 0))
      const total = [...gramsByFamily.values()].reduce((a, b) => a + b, 0)
      const dominant = [...gramsByFamily.entries()].sort((a, b) => b[1] - a[1])[0][0]
      let unit: string | null = null
      let quantity: number
      if (dominant.startsWith('count:')) {
        const du = dominant.slice('count:'.length)
        unit = du === 'piece' ? null : du
        const back = fromGrams(itemKey, total, unit)
        quantity = back ?? total
        if (back === null) unit = 'g'
      } else if (isLiquid(itemKey) && fromGrams(itemKey, total, 'ml') !== null) {
        quantity = fromGrams(itemKey, total, 'ml') as number
        unit = 'ml'
      } else {
        quantity = total
        unit = 'g'
      }
      lines.push({ quantity, unit, cs: measured, grams: total })
    } else {
      for (const c of measured) {
        const k = familyOf(c)
        const f = families.get(k) ?? { key: k, unit: c.unit, cs: [] }
        f.cs.push(c)
        families.set(k, f)
      }
      for (const f of families.values()) {
        if (f.key === 'mass' || f.key === 'volume') {
          const baseUnit = f.key === 'mass' ? 'g' : 'ml'
          const total = f.cs.reduce((s, c) => s + (c.quantity ?? 0) * (unitById(c.unit)?.factor ?? 1), 0)
          lines.push({ quantity: total, unit: baseUnit, cs: f.cs, grams: f.cs.every((c) => c.grams !== null) ? f.cs.reduce((s, c) => s + (c.grams ?? 0), 0) : null })
        } else {
          const total = f.cs.reduce((s, c) => s + (c.quantity ?? 0), 0)
          lines.push({ quantity: total, unit: f.unit, cs: f.cs, grams: f.cs.every((c) => c.grams !== null) ? f.cs.reduce((s, c) => s + (c.grams ?? 0), 0) : null })
        }
      }
      if (lines.length === 0) lines.push({ quantity: null, unit: null, cs, grams: null })
      if (lines.length > 1) warnings.push(`"${name}" appears in units that cannot be added together; kept as one line`)
    }

    const firstOfKey = items.length
    for (const ln of lines) {
      let { quantity, unit } = ln
      let approximate = allBridgeable
      // tick key: the family of what was merged, not of what is displayed, so 60 ml of spoons -> grams keeps the tick
      const keyFamily = allBridgeable ? 'mixed' : ((): string => { const f = familyOf(ln.cs[0]); return f.startsWith('count:') ? f.slice(6) === 'piece' ? '' : f.slice(6) : f })()
      let pantryNote: string | null = null

      // pantry
      if (usePantry && quantity !== null && pantry.length) {
        const stock = pantry.filter((p) => p.itemKey === itemKey && !(opts.today && p.expiresOn && p.expiresOn < opts.today))
        if (stock.length) {
          if ((opts.quantitylessPantryCovers ?? true) && stock.some((p) => p.quantity === null)) {
            covered.push({ itemKey, name, reason: 'pantry-unknown-amount', needed: displayAmount(quantity, unit) })
            continue
          }
          // the need in the units the stock is written in
          let have = 0
          let comparable = true
          const needBase = needInBase(itemKey, quantity, unit)
          for (const p of stock) {
            const h = needInBase(itemKey, p.quantity ?? 0, p.unit)
            if (h === null || needBase === null || h.kind !== needBase.kind) {
              const g = p.quantity === null ? null : toGrams(itemKey, p.quantity, p.unit)
              const needG = ln.grams ?? toGrams(itemKey, quantity, unit)
              if (g === null || needG === null) {
                comparable = false
                continue
              }
              have += g / needG * (needBase?.value ?? quantity) // express stock in the need's own units
              continue
            }
            have += h.value
          }
          if (comparable && needBase) {
            const remaining = needBase.value - have
            if (remaining <= 1e-9) {
              covered.push({ itemKey, name, reason: 'pantry', needed: displayAmount(quantity, unit) })
              continue
            }
            const ratio = remaining / needBase.value
            pantryNote = `you have some (${Math.round((1 - ratio) * 100)}% of it)`
            quantity = quantity * ratio
          } else if (!comparable) {
            pantryNote = 'check your pantry: amounts in different units'
          }
        }
      }

      // present it in friendly units, rounded up to something you can buy
      let outQ: number | null = quantity
      let outU: string | null = unit
      if (quantity !== null) {
        const u = unitById(unit)
        if (u?.dim === 'mass') {
          const f = friendlyMass(quantity * u.factor, system)
          outU = f.unit
          outQ = niceCeil(f.unit, f.quantity, system)
        } else if (u?.dim === 'volume') {
          const ml = quantity * u.factor
          const food = findFood(itemKey)
          if (ml < 60) {
            // a few spoons: say spoons, in both systems
            const f = friendlyVolume(ml, 'us')
            outU = f.unit
            outQ = niceCeil(f.unit, f.quantity, 'us')
          } else if (system === 'metric' && !isLiquid(itemKey) && food?.density) {
            const f = friendlyMass(ml * food.density, system)
            outU = f.unit
            outQ = niceCeil(f.unit, f.quantity, system)
            approximate = true
          } else {
            const f = friendlyVolume(ml, system)
            outU = f.unit
            outQ = niceCeil(f.unit, f.quantity, system)
          }
        } else {
          outQ = niceCeil(unit ?? 'piece', quantity, system)
          const rule = PURCHASE_RULES[itemKey]
          if (rule && unit === rule.from) {
            outQ = Math.ceil(quantity / rule.per - 1e-9)
            outU = rule.to
          }
        }
        if (outQ <= 0) outQ = 1
      }
      const preserved = /^(canned|frozen) /.test(itemKey)
      // "1 tbsp ground coriander" and "1 tsp coriander" are one line: if any of them is the dried kind, the line goes with the dried goods
      const driedName = ln.cs.map((c) => c.name).find((n) => /\b(ground|dried|powdered|dehydrated)\b/i.test(n))
      const info = aisleFor(preserved ? itemKey : (driedName ?? name), opts.aisleOverrides)
      const shownName = preserved && !new RegExp(`\\b(${itemKey.split(' ')[0]}|tinned)\\b`, 'i').test(name) ? `${capitalize(itemKey.split(' ')[0])} ${name.toLowerCase()}` : name
      // a teaspoon of an herb that is not called fresh is the jar, not the bunch: "coriander 1 tsp" is a spice
      let aisle = info.aisle
      let shelf = info.shelf ?? null
      if (aisle === 'Produce' && outU === 'tsp' && DRIED_HERB_RE.test(itemKey) && !/\b(fresh|leaf|leaves|sprigs?|bunch|stalks?)\b/i.test(`${name} ${ln.cs.map((c) => c.name).join(' ')}`)) {
        aisle = 'Pantry'
        shelf = 'spices'
      }
      const lineNotes = [...notes]
      if (pantryNote) lineNotes.push(pantryNote)
      items.push({
        lineKey: `${itemKey}|${keyFamily}`,
        itemKey, name: shownName, quantity: outQ, unit: outU, display: displayAmount(outQ, outU),
        aisle, shelf, optional: onlyOptional && optionalMode !== 'include',
        recipes, notes: lineNotes, approximate: approximate || (ln.cs.length > 1 && ln.cs.some((c) => c.unit !== ln.cs[0].unit)),
      })
    }

    // amounts that cannot be added (2 heads, 1 bunch): one line that says both, never an invented conversion
    if (items.length - firstOfKey > 1) {
      const parts = items.splice(firstOfKey)
      const shown = parts.map((p) => p.display).filter(Boolean)
      const first = parts[0]
      items.push({
        ...first,
        lineKey: `${itemKey}|multi`,
        name: shown.length ? `${first.name}: ${shown.join(' + ')}` : first.name,
        quantity: null, unit: null, display: '',
        optional: parts.every((p) => p.optional),
        notes: [...new Set(parts.flatMap((p) => p.notes))],
        approximate: parts.some((p) => p.approximate),
      })
    }
  }

  items.sort((a, b) => {
    const ai = AISLE_ORDER.indexOf(a.aisle) - AISLE_ORDER.indexOf(b.aisle)
    if (ai) return ai
    const sh = (a.shelf ?? '').localeCompare(b.shelf ?? '')
    return sh || a.name.localeCompare(b.name)
  })
  // uniqueness of lineKey even when two lines share item and unit (cannot happen by construction, but a sync key must be unique)
  const seen = new Map<string, number>()
  for (const it of items) {
    const n = seen.get(it.lineKey) ?? 0
    seen.set(it.lineKey, n + 1)
    if (n > 0) it.lineKey = `${it.lineKey}#${n + 1}`
  }
  return { items, covered, unitSystem: system, recipeCount: recipeIds.size, mealCount, warnings }
}

/** An amount reduced to something comparable: grams, millilitres or a count of one unit. */
function needInBase(_itemKey: string, quantity: number, unit: string | null): { kind: string; value: number } | null {
  const u = unitById(unit)
  if (u?.dim === 'mass') return { kind: 'mass', value: quantity * u.factor }
  if (u?.dim === 'volume') return { kind: 'volume', value: quantity * u.factor }
  if (!u || u.dim === 'count') return { kind: `count:${unit ?? 'piece'}`, value: quantity }
  return null
}
