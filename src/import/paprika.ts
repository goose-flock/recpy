// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Paprika importer. A .paprikarecipes file is a zip; each entry is a gzip-compressed
 * JSON document for one recipe. A bare .paprikarecipe (one gzipped JSON) and plain JSON
 * are accepted too.
 */
import { collapse, htmlToText } from '../lib/text'
import { parseIngredientBlock } from './ingredient-line'
import { parseDurationText, parseYield } from './schema-recipe'
import { detectTimers, splitInstructionText } from './steps'
import { emptyRecipe, type DeclaredNutrition, type ImportedRecipe, type ImportResult } from './types'
import { defaultCodec, listZip, readZipEntry, type Codec } from './zip'

type Obj = Record<string, unknown>

const s = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** "Calories: 320; Protein: 12g; Total Fat 10g". */
export function parseNutritionText(text: string | null): DeclaredNutrition | null {
  if (!text) return null
  const num = (re: RegExp): number | null => {
    const m = re.exec(text)
    return m ? Number(m[1].replace(',', '.')) : null
  }
  /** "Protein: 9 g" first, then "9 g protein". */
  const macro = (label: string): number | null =>
    num(new RegExp(`${label}\\D{0,12}(\\d+(?:[.,]\\d+)?)`, 'i')) ?? num(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*g\\s*(?:of\\s+)?${label}`, 'i'))
  const n: DeclaredNutrition = {
    kcal: num(/(\d+(?:[.,]\d+)?)\s*(?:kcal|calories|cal)\b/i) ?? num(/(?:calories|energy|kcal)\D{0,12}(\d+(?:[.,]\d+)?)/i),
    proteinG: macro('protein'),
    carbG: macro('carb(?:ohydrate)?s?'),
    fatG: macro('fat'),
    fiberG: macro('fib(?:er|re)'),
    sugarG: macro('sugars?'),
    sodiumMg: num(/sodium\D{0,12}(\d+(?:[.,]\d+)?)/i),
    servingSize: null,
  }
  return n.kcal !== null || n.proteinG !== null || n.carbG !== null || n.fatG !== null ? n : null
}

export function paprikaToRecipe(j: Obj): ImportedRecipe {
  const r = emptyRecipe('paprika')
  r.title = s(j.name) ?? ''
  r.externalId = s(j.uid)
  r.sourceUrl = s(j.source_url)
  r.author = s(j.source)
  r.description = s(j.description) ? collapse(htmlToText(String(j.description))) : null
  r.notes = s(j.notes) ? htmlToText(String(j.notes)) : null
  r.imageUrl = s(j.image_url)
  r.imageBase64 = s(j.photo_data)
  const y = parseYield(s(j.servings) ?? undefined)
  r.servings = y.servings
  r.servingsMax = y.servingsMax
  r.yieldLabel = y.label
  r.prepSec = parseDurationText(s(j.prep_time))
  r.cookSec = parseDurationText(s(j.cook_time))
  r.totalSec = parseDurationText(s(j.total_time))
  if (r.totalSec === null && (r.prepSec !== null || r.cookSec !== null)) r.totalSec = (r.prepSec ?? 0) + (r.cookSec ?? 0)
  const cats = Array.isArray(j.categories) ? j.categories.filter((c): c is string => typeof c === 'string' && !!c.trim()).map((c) => c.trim()) : []
  r.category = cats.slice(0, 1)
  r.tags = cats.map((c) => c.toLowerCase())
  const rating = typeof j.rating === 'number' ? j.rating : Number(j.rating)
  r.rating = Number.isFinite(rating) && rating >= 1 && rating <= 5 ? Math.round(rating) : null
  r.nutrition = parseNutritionText(s(j.nutritional_info))

  const lines = (s(j.ingredients) ?? '').split(/\r?\n/)
  for (const g of parseIngredientBlock(lines)) for (const p of g.lines) r.ingredients.push({ group: g.heading, parsed: p })
  r.steps = splitInstructionText(s(j.directions) ?? '').map((text) => ({ section: null, text, timers: detectTimers(text) }))

  if (!r.title) r.warnings.push('no title')
  if (r.ingredients.length === 0) r.warnings.push('no ingredients')
  if (r.steps.length === 0) r.warnings.push('no directions')
  return r
}

const isGzip = (b: Uint8Array): boolean => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b

async function decodeJson(bytes: Uint8Array, codec: Codec): Promise<Obj> {
  const raw = isGzip(bytes) ? await codec.gunzip(bytes) : bytes
  const j: unknown = JSON.parse(new TextDecoder().decode(raw))
  if (typeof j !== 'object' || j === null || Array.isArray(j)) throw new Error('not a recipe object')
  return j as Obj
}

/** Import a .paprikarecipes archive, a single .paprikarecipe, or plain JSON bytes. Never throws; failures become warnings. */
export async function importPaprika(bytes: Uint8Array, codec: Codec = defaultCodec()): Promise<ImportResult> {
  const warnings: string[] = []
  const recipes: ImportedRecipe[] = []
  const isZip = bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
  if (!isZip) {
    try {
      recipes.push(paprikaToRecipe(await decodeJson(bytes, codec)))
    } catch (e) {
      warnings.push(`could not read the file: ${e instanceof Error ? e.message : String(e)}`)
    }
    return { recipes, warnings }
  }
  let entries
  try {
    entries = listZip(bytes)
  } catch (e) {
    return { recipes, warnings: [`could not read the archive: ${e instanceof Error ? e.message : String(e)}`] }
  }
  for (const e of entries) {
    if (e.name.endsWith('/') || !/\.paprikarecipe$/i.test(e.name)) continue
    try {
      const data = await readZipEntry(bytes, e, codec)
      recipes.push(paprikaToRecipe(await decodeJson(data, codec)))
    } catch (err) {
      warnings.push(`${e.name}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  if (recipes.length === 0 && warnings.length === 0) warnings.push('the archive has no .paprikarecipe entries')
  return { recipes, warnings }
}
