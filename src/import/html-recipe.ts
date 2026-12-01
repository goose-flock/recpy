// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Entry point for web pages: JSON-LD first, microdata as the fallback, plain text as the last resort. */
import { parseHtml } from './html'
import { recipesFromJsonLd } from './jsonld'
import { recipesFromMicrodata } from './microdata'
import type { ImportedRecipe, ImportResult } from './types'
import { normalizeItemKey } from '../lib/item'

const richness = (r: ImportedRecipe): number => r.ingredients.length * 2 + r.steps.length * 2 + (r.servings ? 1 : 0) + (r.totalSec ? 1 : 0) + (r.nutrition ? 1 : 0) + (r.imageUrl ? 1 : 0)

export interface HtmlImportOptions {
  /** The page URL, stored as the recipe's source. */
  url?: string
}

/** Recipes found on a page. Never throws; an empty list plus warnings means "nothing usable". */
export function importRecipesFromHtml(html: string, opts: HtmlImportOptions = {}): ImportResult {
  try {
    return importUnsafe(html, opts)
  } catch (e) {
    return { recipes: [], warnings: [`could not read the page: ${e instanceof Error ? e.message : String(e)}`] }
  }
}

function importUnsafe(html: string, opts: HtmlImportOptions): ImportResult {
  const warnings: string[] = []
  let root
  try {
    root = parseHtml(html)
  } catch (e) {
    return { recipes: [], warnings: [`could not read the page: ${e instanceof Error ? e.message : String(e)}`] }
  }
  const url = opts.url ?? null
  const ld = recipesFromJsonLd(root, url)
  warnings.push(...ld.warnings)
  const md = recipesFromMicrodata(root, url)
  const chosen = new Map<string, ImportedRecipe>()
  for (const r of [...ld.recipes, ...md]) {
    if (!r.title && r.ingredients.length === 0) continue
    const key = normalizeItemKey(r.title) || `untitled-${chosen.size}`
    const cur = chosen.get(key)
    if (!cur || richness(r) > richness(cur)) chosen.set(key, r)
  }
  const recipes = [...chosen.values()].filter((r) => r.ingredients.length > 0 || r.steps.length > 0)
  if (recipes.length === 0) warnings.push('no recipe found: the page has no schema.org Recipe data')
  return { recipes, warnings }
}
