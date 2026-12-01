// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** JSON-LD: find the Recipe nodes in a page, however the site nested them. */
import { findAll, parseHtml, rawTextOf, type HtmlNode } from './html'
import { normalizeSchemaRecipe, typeList } from './schema-recipe'
import type { ImportedRecipe } from './types'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Repair the usual breakage: CDATA / comment wrappers, raw control characters in strings, trailing commas. */
export function parseLooseJson(text: string): unknown {
  let t = text.trim()
  t = t.replace(/^\s*<!--/, '').replace(/-->\s*$/, '').replace(/^\s*\/\/\s*<!\[CDATA\[/, '').replace(/\/\/\s*\]\]>\s*$/, '')
  t = t.replace(/^\s*\/\*\s*<!\[CDATA\[\s*\*\//, '').replace(/\/\*\s*\]\]>\s*\*\/\s*$/, '').trim()
  t = t.replace(/^﻿/, '')
  try {
    return JSON.parse(t)
  } catch {
    // fall through to repairs
  }
  let repaired = ''
  let inStr = false
  let esc = false
  for (const ch of t) {
    if (inStr) {
      if (esc) {
        repaired += ch
        esc = false
      } else if (ch === '\\') {
        repaired += ch
        esc = true
      } else if (ch === '"') {
        repaired += ch
        inStr = false
      } else if (ch === '\n') repaired += '\\n'
      else if (ch === '\r') repaired += ''
      else if (ch === '\t') repaired += ' '
      else if (ch.charCodeAt(0) < 0x20) repaired += ' '
      else repaired += ch
    } else {
      if (ch === '"') inStr = true
      repaired += ch
    }
  }
  repaired = repaired.replace(/,\s*([}\]])/g, '$1')
  return JSON.parse(repaired)
}

export interface JsonLdBlock {
  value: unknown
  error: string | null
}

export function extractJsonLdBlocks(root: HtmlNode): JsonLdBlock[] {
  const scripts = findAll(root, (n) => n.tag === 'script' && /ld\+json/i.test(n.attrs.type ?? ''))
  return scripts.map((s) => {
    const text = rawTextOf(s)
    try {
      return { value: parseLooseJson(text), error: null }
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : String(e) }
    }
  })
}

/** Index every node with an @id so {"@id": "..."} references resolve. */
function indexIds(value: unknown, into: Map<string, Obj>, depth = 0): void {
  if (depth > 40) return
  if (Array.isArray(value)) value.forEach((v) => indexIds(v, into, depth + 1))
  else if (isObj(value)) {
    const id = value['@id']
    if (typeof id === 'string' && Object.keys(value).length > 1 && !into.has(id)) into.set(id, value)
    for (const v of Object.values(value)) indexIds(v, into, depth + 1)
  }
}

function resolveRefs(node: Obj, ids: Map<string, Obj>): Obj {
  const out: Obj = { ...node }
  for (const key of ['author', 'image', 'nutrition', 'recipeInstructions', 'creator', 'publisher']) {
    const v = out[key]
    const fix = (x: unknown): unknown => {
      if (isObj(x) && typeof x['@id'] === 'string' && Object.keys(x).length === 1) return ids.get(x['@id']) ?? x
      return x
    }
    out[key] = Array.isArray(v) ? v.map(fix) : fix(v)
  }
  return out
}

function collectRecipeNodes(value: unknown, out: Obj[], seen: Set<unknown>, depth = 0): void {
  if (!value || typeof value !== 'object' || seen.has(value) || depth > 40) return
  seen.add(value)
  if (Array.isArray(value)) {
    value.forEach((v) => collectRecipeNodes(v, out, seen, depth + 1))
    return
  }
  const o = value as Obj
  if (typeList(o).includes('Recipe')) out.push(o)
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasPart', 'about']) {
    if (key in o) collectRecipeNodes(o[key], out, seen, depth + 1)
  }
}

export interface JsonLdResult {
  recipes: ImportedRecipe[]
  warnings: string[]
}

export function recipesFromJsonLd(html: string | HtmlNode, sourceUrl: string | null = null): JsonLdResult {
  const root = typeof html === 'string' ? parseHtml(html) : html
  const blocks = extractJsonLdBlocks(root)
  const warnings: string[] = []
  const ids = new Map<string, Obj>()
  for (const b of blocks) if (b.value) indexIds(b.value, ids)
  const nodes: Obj[] = []
  const seen = new Set<unknown>()
  blocks.forEach((b, i) => {
    if (b.error) warnings.push(`JSON-LD block ${i + 1} is not valid JSON (${b.error})`)
    else collectRecipeNodes(b.value, nodes, seen)
  })
  return { recipes: nodes.map((n) => normalizeSchemaRecipe(resolveRefs(n, ids), 'jsonld', sourceUrl)), warnings }
}
