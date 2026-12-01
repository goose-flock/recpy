// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Units: names, dimensions and conversions.
 * Storage convention: real units. Mass in grams, volume in
 * millilitres, counts as plain numbers. Display system (metric / US) is a setting.
 */

export type Dimension = 'mass' | 'volume' | 'count' | 'length'

export interface UnitDef {
  id: string
  dim: Dimension
  /** Multiplier to the base unit: g for mass, ml for volume, 1 for count, cm for length. */
  factor: number
  system: 'metric' | 'us' | 'neutral'
  /** Lowercase spellings that mean this unit (without trailing dot). */
  names: string[]
  /** A container or natural unit that is never converted to mass or volume without a food table. */
  container?: boolean
}

const U = (id: string, dim: Dimension, factor: number, system: UnitDef['system'], names: string[], container = false): UnitDef => ({
  id, dim, factor, system, names, container,
})

export const UNITS: UnitDef[] = [
  U('mg', 'mass', 0.001, 'metric', ['mg', 'milligram', 'milligrams']),
  U('g', 'mass', 1, 'metric', ['g', 'gr', 'gram', 'grams', 'gramme', 'grammes', 'grm']),
  U('kg', 'mass', 1000, 'metric', ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'kilogramme']),
  U('oz', 'mass', 28.3495, 'us', ['oz', 'ounce', 'ounces']),
  U('lb', 'mass', 453.592, 'us', ['lb', 'lbs', 'pound', 'pounds', '#']),
  U('ml', 'volume', 1, 'metric', ['ml', 'mls', 'milliliter', 'milliliters', 'millilitre', 'millilitres']),
  U('cl', 'volume', 10, 'metric', ['cl', 'centiliter', 'centilitre', 'centilitres', 'centiliters']),
  U('dl', 'volume', 100, 'metric', ['dl', 'deciliter', 'decilitre', 'deciliters', 'decilitres']),
  U('l', 'volume', 1000, 'metric', ['l', 'lt', 'liter', 'liters', 'litre', 'litres']),
  U('tsp', 'volume', 4.92892, 'us', ['tsp', 'tsps', 'teaspoon', 'teaspoons', 'tspn', 'tsb', 'ts']),
  U('tbsp', 'volume', 14.7868, 'us', ['tbsp', 'tbsps', 'tablespoon', 'tablespoons', 'tbs', 'tbl', 'tbls', 'tblsp', 'tblspn', 'tb']),
  U('floz', 'volume', 29.5735, 'us', ['fl oz', 'floz', 'fluid ounce', 'fluid ounces', 'fl ounce', 'fl ounces']),
  U('cup', 'volume', 236.588, 'us', ['cup', 'cups']),
  U('pint', 'volume', 473.176, 'us', ['pint', 'pints', 'pt']),
  U('quart', 'volume', 946.353, 'us', ['quart', 'quarts', 'qt']),
  U('gallon', 'volume', 3785.41, 'us', ['gallon', 'gallons', 'gal']),
  U('cm', 'length', 1, 'metric', ['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres']),
  U('inch', 'length', 2.54, 'us', ['inch', 'inches']),
  U('piece', 'count', 1, 'neutral', ['piece', 'pieces', 'pc', 'pcs', 'whole', 'each', 'ea', 'item', 'items', 'unit', 'units']),
  U('dozen', 'count', 12, 'neutral', ['dozen', 'doz']),
  U('clove', 'count', 1, 'neutral', ['clove', 'cloves']),
  U('slice', 'count', 1, 'neutral', ['slice', 'slices']),
  U('pinch', 'count', 1, 'neutral', ['pinch', 'pinches']),
  U('dash', 'count', 1, 'neutral', ['dash', 'dashes', 'splash', 'splashes', 'drizzle', 'glug']),
  U('drop', 'count', 1, 'neutral', ['drop', 'drops']),
  U('handful', 'count', 1, 'neutral', ['handful', 'handfuls']),
  U('knob', 'count', 1, 'neutral', ['knob', 'knobs']),
  U('sprig', 'count', 1, 'neutral', ['sprig', 'sprigs']),
  U('stalk', 'count', 1, 'neutral', ['stalk', 'stalks', 'stem', 'stems', 'rib', 'ribs']),
  U('head', 'count', 1, 'neutral', ['head', 'heads']),
  U('bulb', 'count', 1, 'neutral', ['bulb', 'bulbs']),
  U('bunch', 'count', 1, 'neutral', ['bunch', 'bunches']),
  U('ball', 'count', 1, 'neutral', ['ball', 'balls']),
  U('sheet', 'count', 1, 'neutral', ['sheet', 'sheets']),
  U('fillet', 'count', 1, 'neutral', ['fillet', 'fillets', 'filet', 'filets']),
  U('stick', 'count', 1, 'neutral', ['stick', 'sticks']),
  U('leaf', 'count', 1, 'neutral', ['leaf', 'leaves']),
  U('rasher', 'count', 1, 'neutral', ['rasher', 'rashers', 'strip', 'strips']),
  U('can', 'count', 1, 'neutral', ['can', 'cans', 'tin', 'tins'], true),
  U('jar', 'count', 1, 'neutral', ['jar', 'jars'], true),
  U('pkg', 'count', 1, 'neutral', ['package', 'packages', 'pkg', 'pkgs', 'pack', 'packs', 'packet', 'packets', 'pouch', 'sachet', 'sachets'], true),
  U('bottle', 'count', 1, 'neutral', ['bottle', 'bottles'], true),
  U('carton', 'count', 1, 'neutral', ['carton', 'cartons', 'tub', 'tubs'], true),
  U('bag', 'count', 1, 'neutral', ['bag', 'bags'], true),
  U('box', 'count', 1, 'neutral', ['box', 'boxes'], true),
]

const BY_ID = new Map(UNITS.map((u) => [u.id, u]))
const BY_NAME = new Map<string, UnitDef>()
for (const u of UNITS) for (const n of u.names) BY_NAME.set(n, u)

export const unitById = (id: string | null | undefined): UnitDef | undefined => (id ? BY_ID.get(id) : undefined)

/** Longest multi-word unit spellings first, so "fl oz" wins over "fl". */
export const MULTI_WORD_UNITS = UNITS.flatMap((u) => u.names.filter((n) => n.includes(' '))).sort((a, b) => b.length - a.length)

/**
 * Look a unit up by spelling. Case matters only for the single letters T (tablespoon),
 * t (teaspoon) and C/c (cup), which are common in US home recipes.
 */
export function lookupUnit(text: string): UnitDef | undefined {
  const t = text.trim().replace(/\.$/, '')
  if (t === 'T') return BY_ID.get('tbsp')
  if (t === 't') return BY_ID.get('tsp')
  if (t === 'C' || t === 'c') return BY_ID.get('cup')
  if (t === 'L') return BY_ID.get('l')
  return BY_NAME.get(t.toLowerCase())
}

export const isCountable = (id: string | null): boolean => !id || unitById(id)?.dim === 'count'

/** Convert to the dimension's base unit (g, ml, count, cm). Null for unknown units. */
export function toBase(quantity: number, unitId: string | null): { dim: Dimension; value: number } | null {
  if (!unitId) return { dim: 'count', value: quantity }
  const u = BY_ID.get(unitId)
  if (!u) return null
  return { dim: u.dim, value: quantity * u.factor }
}

export function convert(quantity: number, from: string, to: string): number | null {
  const a = BY_ID.get(from)
  const b = BY_ID.get(to)
  if (!a || !b || a.dim !== b.dim || a.dim === 'count') return null
  return (quantity * a.factor) / b.factor
}

export type UnitSystem = 'metric' | 'us'

/**
 * Pick a friendly unit for an amount in base units (g or ml) in the given system.
 * Returns the quantity in that unit, unrounded.
 */
export function friendlyMass(grams: number, system: UnitSystem): { quantity: number; unit: string } {
  if (system === 'us') {
    if (grams >= 453.592 * 0.9) return { quantity: grams / 453.592, unit: 'lb' }
    return { quantity: grams / 28.3495, unit: 'oz' }
  }
  if (grams >= 1000) return { quantity: grams / 1000, unit: 'kg' }
  return { quantity: grams, unit: 'g' }
}

export function friendlyVolume(ml: number, system: UnitSystem): { quantity: number; unit: string } {
  if (system === 'us') {
    if (ml >= 3785.41 * 0.9) return { quantity: ml / 3785.41, unit: 'gallon' }
    if (ml >= 236.588 * 0.9) return { quantity: ml / 236.588, unit: 'cup' }
    if (ml >= 14.7868 * 0.9) return { quantity: ml / 14.7868, unit: 'tbsp' }
    return { quantity: ml / 4.92892, unit: 'tsp' }
  }
  if (ml >= 1000) return { quantity: ml / 1000, unit: 'l' }
  return { quantity: ml, unit: 'ml' }
}

/** Display names for a quantity ("1 clove", "2 cloves"). */
export function unitLabel(id: string | null, quantity: number): string {
  if (!id || id === 'piece') return ''
  const plural: Record<string, string> = {
    clove: 'cloves', slice: 'slices', pinch: 'pinches', dash: 'dashes', can: 'cans', jar: 'jars', pkg: 'pkgs',
    bunch: 'bunches', sprig: 'sprigs', stalk: 'stalks', head: 'heads', bulb: 'bulbs', sheet: 'sheets', ball: 'balls',
    fillet: 'fillets', stick: 'sticks', leaf: 'leaves', bottle: 'bottles', carton: 'cartons', bag: 'bags',
    box: 'boxes', handful: 'handfuls', knob: 'knobs', drop: 'drops', rasher: 'rashers', dozen: 'dozen',
    cup: 'cups', pint: 'pints', quart: 'quarts', gallon: 'gallons', inch: 'inches',
  }
  return quantity > 1 && plural[id] ? plural[id] : id
}
