// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Turns a schema.org-shaped Recipe object (from JSON-LD or rebuilt from microdata)
 * into an ImportedRecipe. Everything is optional and defensive: real pages put
 * strings where objects belong and arrays where strings belong.
 */
import { htmlToText, collapse, decodeEntities } from '../lib/text'
import { parseIngredientBlock } from './ingredient-line'
import { splitInstructionText, detectTimers } from './steps'
import { emptyRecipe, type DeclaredNutrition, type ImportedRecipe, type ImportedStep, type ImportSource } from './types'
import { parseNumber, expandVulgar } from '../lib/fractions'

type Json = unknown
type Obj = Record<string, Json>

const isObj = (v: Json): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const arr = (v: Json): Json[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v])

export function typeList(node: Obj): string[] {
  return arr(node['@type']).filter((t): t is string => typeof t === 'string').map((t) => t.replace(/^.*[/#:]/, ''))
}

/** A string out of anything a page might put there. */
export function str(v: Json): string | null {
  if (v === undefined || v === null) return null
  if (typeof v === 'string') return collapse(htmlToText(v)) || null
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) {
    for (const x of v) {
      const s = str(x)
      if (s) return s
    }
    return null
  }
  if (isObj(v)) return str(v.name ?? v.text ?? v['@value'] ?? v.url)
  return null
}

function strList(v: Json): string[] {
  const out: string[] = []
  for (const x of arr(v)) {
    if (typeof x === 'string') out.push(...x.split(/\s*[,;|]\s*/).map((s) => collapse(htmlToText(s))).filter(Boolean))
    else {
      const s = str(x)
      if (s) out.push(s)
    }
  }
  return [...new Set(out)]
}

/** ISO 8601 duration to seconds: PT1H15M, P0DT45M, PT90M, P1DT2H. */
export function parseIsoDuration(v: Json): number | null {
  const s = typeof v === 'string' ? v.trim() : ''
  const m = /^P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(s)
  if (!m || s.length <= 1) return null
  const [w, d, h, mi, se] = m.slice(1).map((x) => (x ? Number(x) : 0))
  const total = w * 604800 + d * 86400 + h * 3600 + mi * 60 + se
  return total > 0 ? Math.round(total) : null
}

/** "1 hr 5 mins", "20 min", "1 hour 30 minutes", "1:30", "45". Bare numbers are minutes. */
export function parseDurationText(v: Json): number | null {
  if (typeof v === 'number') return v > 0 ? Math.round(v * 60) : null
  if (typeof v !== 'string') return null
  const iso = parseIsoDuration(v)
  if (iso !== null) return iso
  const s = expandVulgar(v.toLowerCase().trim())
  if (!s) return null
  let total = 0
  let any = false
  const re = /(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const n = parseNumber(m[1])
    if (n === null) continue
    const u = m[2][0]
    total += u === 'd' ? n * 86400 : u === 'h' ? n * 3600 : u === 'm' ? n * 60 : n
    any = true
  }
  if (any) return Math.round(total)
  const colon = /^(\d+):(\d{2})$/.exec(s)
  if (colon) return Number(colon[1]) * 3600 + Number(colon[2]) * 60
  if (/^\d+$/.test(s)) return Number(s) * 60
  return null
}

export interface Yield {
  servings: number | null
  servingsMax: number | null
  label: string | null
}

/** "4", "4 servings", "Serves 4-6", "Makes 12 cookies", ["4", "4 servings"], 6. */
export function parseYield(v: Json): Yield {
  const none: Yield = { servings: null, servingsMax: null, label: null }
  const items = arr(v).map((x) => (typeof x === 'number' ? String(x) : str(x))).filter((x): x is string => !!x)
  if (items.length === 0) return none
  // prefer the entry that has words ("4 servings") over a bare number, but fall back
  const cand = items.find((s) => /[a-z]/i.test(s) && /\d/.test(s)) ?? items[0]
  const s = expandVulgar(cand.toLowerCase())
  const range = /(\d+(?:[.,]\d+)?)\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?)/.exec(s)
  const single = /(\d+(?:[.,]\d+)?)/.exec(s)
  let low: number | null = null
  let high: number | null = null
  let tail = ''
  if (range) {
    low = parseNumber(range[1])
    high = parseNumber(range[2])
    tail = s.slice((range.index ?? 0) + range[0].length)
  } else if (single) {
    low = parseNumber(single[1])
    tail = s.slice((single.index ?? 0) + single[0].length)
  }
  if (low === null || low <= 0 || low > 500) return none
  const label = collapse(tail.replace(/^[\s:)-]+|[\s(-]+$/g, '').replace(/\(.*$/, ''))
  return { servings: low, servingsMax: high && high > low ? high : null, label: label && /[a-z]/.test(label) ? label : null }
}

function numWithUnit(v: Json): number | null {
  const s = typeof v === 'number' ? String(v) : str(v)
  if (!s) return null
  const m = /(\d+(?:[.,]\d+)?)/.exec(s.replace(/(\d),(\d{3})/g, '$1$2'))
  return m ? parseNumber(m[1]) : null
}

export function parseNutrition(v: Json): DeclaredNutrition | null {
  if (!isObj(v)) return null
  const n: DeclaredNutrition = {
    kcal: numWithUnit(v.calories), proteinG: numWithUnit(v.proteinContent), carbG: numWithUnit(v.carbohydrateContent),
    fatG: numWithUnit(v.fatContent), fiberG: numWithUnit(v.fiberContent), sugarG: numWithUnit(v.sugarContent),
    sodiumMg: null, servingSize: str(v.servingSize),
  }
  const sodium = str(v.sodiumContent)
  if (sodium) {
    const sv = numWithUnit(sodium)
    n.sodiumMg = sv === null ? null : /\bmg\b/i.test(sodium) ? sv : /\bg\b/i.test(sodium) ? sv * 1000 : sv
  }
  const any = n.kcal !== null || n.proteinG !== null || n.carbG !== null || n.fatG !== null
  return any ? n : null
}

function imageUrl(v: Json): string | null {
  for (const x of arr(v)) {
    if (typeof x === 'string' && x.trim()) return x.trim()
    if (isObj(x)) {
      const u = x.url ?? x.contentUrl ?? x['@id']
      if (typeof u === 'string' && u.trim()) return u.trim()
    }
  }
  return null
}

/** Flatten recipeInstructions in all the shapes pages use. */
export function flattenInstructions(v: Json, section: string | null = null): Array<{ section: string | null; text: string }> {
  const out: Array<{ section: string | null; text: string }> = []
  for (const x of arr(v)) {
    if (typeof x === 'string') {
      for (const t of splitInstructionText(x)) out.push({ section, text: t })
    } else if (isObj(x)) {
      const types = typeList(x)
      if (types.includes('HowToSection') || (x.itemListElement !== undefined && !x.text)) {
        const name = str(x.name) ?? section
        out.push(...flattenInstructions(x.itemListElement, name))
      } else if (types.includes('ItemList')) {
        out.push(...flattenInstructions(x.itemListElement, section))
      } else {
        const text = str(x.text) ?? str(x.description) ?? str(x.name)
        if (text) for (const t of splitInstructionText(typeof x.text === 'string' ? x.text : text)) out.push({ section, text: t })
      }
    }
  }
  return out
}

/** Ingredient lines out of the many shapes a page uses. */
function ingredientLines(v: Json): string[] {
  const out: string[] = []
  for (const x of arr(v)) {
    if (typeof x === 'string') {
      for (const line of decodeEntities(x).split(/\n+/)) {
        const t = collapse(htmlToText(line))
        if (t) out.push(t)
      }
    } else if (isObj(x)) {
      const t = str(x.text ?? x.name ?? x.description)
      if (t) out.push(t)
    }
  }
  return out
}

export function normalizeSchemaRecipe(node: Obj, source: ImportSource, sourceUrl: string | null = null): ImportedRecipe {
  const r = emptyRecipe(source)
  r.sourceUrl = sourceUrl ?? str(node.url) ?? (typeof node.mainEntityOfPage === 'string' ? node.mainEntityOfPage : null)
  r.title = str(node.name) ?? str(node.headline) ?? ''
  r.description = str(node.description) ?? str(node.summary)
  r.imageUrl = imageUrl(node.image ?? node.photo ?? node.thumbnailUrl)
  r.author = str(node.author) ?? str(node.creator)
  r.cuisine = strList(node.recipeCuisine)
  r.category = strList(node.recipeCategory)
  const kw = strList(node.keywords)
  r.tags = [...new Set(kw.map((k) => k.toLowerCase()))]
  const y = parseYield(node.recipeYield ?? node.yield)
  r.servings = y.servings
  r.servingsMax = y.servingsMax
  r.yieldLabel = y.label
  r.prepSec = parseDurationText(node.prepTime)
  r.cookSec = parseDurationText(node.cookTime)
  r.totalSec = parseDurationText(node.totalTime)
  if (r.totalSec === null && (r.prepSec !== null || r.cookSec !== null)) r.totalSec = (r.prepSec ?? 0) + (r.cookSec ?? 0)
  r.nutrition = parseNutrition(node.nutrition)

  const lines = ingredientLines(node.recipeIngredient ?? node.ingredients ?? node.ingredient)
  for (const g of parseIngredientBlock(lines)) for (const p of g.lines) r.ingredients.push({ group: g.heading, parsed: p })

  const steps = flattenInstructions(node.recipeInstructions ?? node.instructions)
  r.steps = steps.map((s): ImportedStep => ({ section: s.section, text: s.text, timers: detectTimers(s.text) }))

  if (!r.title) r.warnings.push('no title')
  if (r.ingredients.length === 0) r.warnings.push('no ingredients')
  if (r.steps.length === 0) r.warnings.push('no steps')
  if (r.servings === null) r.warnings.push('no yield: servings unknown')
  const low = r.ingredients.filter((i) => i.parsed.confidence < 0.6).length
  if (low > 0) r.warnings.push(`${low} ingredient line${low === 1 ? '' : 's'} could not be read confidently`)
  return r
}
