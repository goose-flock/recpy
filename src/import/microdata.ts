// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Microdata (itemscope / itemprop) Recipe reader, including the older
 * data-vocabulary.org flavour. Rebuilds a schema.org-shaped object and hands it to
 * the same normaliser as JSON-LD.
 */
import { decodeEntities } from '../lib/text'
import { parseHtml, textOf, type HtmlNode } from './html'
import { normalizeSchemaRecipe } from './schema-recipe'
import type { ImportedRecipe } from './types'

type Obj = Record<string, unknown>

const RECIPE_TYPE = /(?:schema\.org|data-vocabulary\.org)\/Recipe\/?$/i

function hasItemtypeRecipe(n: HtmlNode): boolean {
  return 'itemscope' in n.attrs && RECIPE_TYPE.test((n.attrs.itemtype ?? '').trim())
}

function propNames(n: HtmlNode): string[] {
  return (n.attrs.itemprop ?? '').split(/\s+/).filter(Boolean)
}

/** Microdata value of a property element. */
function valueOf(n: HtmlNode): string {
  if ('content' in n.attrs && n.tag !== 'meta') return decodeEntities(n.attrs.content)
  switch (n.tag) {
    case 'meta':
      return n.attrs.content ?? ''
    case 'a':
    case 'area':
    case 'link':
      return n.attrs.href ?? ''
    case 'img':
    case 'audio':
    case 'video':
    case 'source':
    case 'embed':
    case 'iframe':
      return n.attrs.src ?? ''
    case 'time':
      return n.attrs.datetime ?? textOf(n)
    case 'data':
    case 'meter':
      return n.attrs.value ?? textOf(n)
    default:
      return textOf(n)
  }
}

/** Collect itemprop descendants of a scope without crossing into nested scopes (they are values). */
function collectProps(scope: HtmlNode): Array<{ name: string; node: HtmlNode }> {
  const out: Array<{ name: string; node: HtmlNode }> = []
  const rec = (n: HtmlNode) => {
    for (const c of n.children) {
      if (c.type !== 'element') continue
      const names = propNames(c)
      for (const name of names) out.push({ name, node: c })
      if ('itemscope' in c.attrs) continue // its props belong to it
      rec(c)
    }
  }
  rec(scope)
  return out
}

function scopeToObject(scope: HtmlNode): Obj {
  const obj: Obj = {}
  const add = (k: string, v: unknown) => {
    const cur = obj[k]
    if (cur === undefined) obj[k] = v
    else if (Array.isArray(cur)) cur.push(v)
    else obj[k] = [cur, v]
  }
  for (const { name, node } of collectProps(scope)) {
    const key = name.replace(/^.*[/#]/, '')
    if ('itemscope' in node.attrs) {
      const nested = scopeToObject(node)
      if (/HowToStep|HowToSection/i.test(node.attrs.itemtype ?? '')) nested['@type'] = (node.attrs.itemtype ?? '').replace(/^.*\//, '')
      // legacy data-vocabulary ingredient: amount + name
      if ((key === 'ingredient' || key === 'ingredients') && (nested.name || nested.amount)) {
        add(key, `${nested.amount ?? ''} ${nested.name ?? ''}`.trim())
      } else add(key, nested)
      continue
    }
    if (key === 'recipeInstructions' || key === 'instructions' || key === 'description') {
      // a container: list items or paragraphs are the steps
      const lis = node.children.length ? listItems(node) : []
      if (lis.length > 1 && key !== 'description') {
        for (const li of lis) add(key, textOf(li))
        continue
      }
    }
    add(key, valueOf(node))
  }
  return obj
}

function listItems(n: HtmlNode): HtmlNode[] {
  const lis: HtmlNode[] = []
  const rec = (x: HtmlNode) => {
    for (const c of x.children) {
      if (c.type !== 'element') continue
      if (c.tag === 'li' || (c.tag === 'p' && x.tag !== 'li')) lis.push(c)
      else rec(c)
    }
  }
  rec(n)
  return lis
}

export function recipesFromMicrodata(html: string | HtmlNode, sourceUrl: string | null = null): ImportedRecipe[] {
  const root = typeof html === 'string' ? parseHtml(html) : html
  const scopes: HtmlNode[] = []
  const rec = (n: HtmlNode) => {
    for (const c of n.children) {
      if (c.type !== 'element') continue
      if (hasItemtypeRecipe(c)) {
        scopes.push(c)
        continue
      }
      rec(c)
    }
  }
  rec(root)
  return scopes.map((s) => normalizeSchemaRecipe({ ...scopeToObject(s), '@type': 'Recipe' }, 'microdata', sourceUrl))
}
