// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The week's ingredients as plain text for the share sheet: one item per line in store order, amount
 * first, so Pantri's bulk add and any notes app read it: `500 g flour`, `2 onions`, `1 bunch parsley (optional)`; a
 * line with no amount is the name alone. Staples and covered lines are left out; no headings. Pure.
 */
import { singularize } from '../../lib/item'
import type { ShoppingLine, ShoppingProjection } from '../../plan/shopping'

/** What a line of text needs from a shopping line (a saved list row has these too). */
export type TextLine = Pick<ShoppingLine, 'name' | 'quantity' | 'unit' | 'display' | 'optional'>

const NEVER_PLURAL = /(?:s|ss|us|is|ch|sh|x|z)$/i

/** "2 onion" reads wrong: a bare count above 1 gets a plural name when the name looks singular. */
function nameFor(line: TextLine): string {
  const name = line.name.trim().toLowerCase()
  const bareCount = line.unit === null && line.quantity !== null && line.quantity > 1
  if (!bareCount) return name
  const words = name.split(' ')
  const last = words[words.length - 1]
  if (singularize(last) !== last || NEVER_PLURAL.test(last) || /^(?:garlic|ginger|rice|flour|salt|pepper|milk|butter|oil|sugar)$/.test(last)) return name
  const plural = /[^aeiou]y$/.test(last) ? `${last.slice(0, -1)}ies` : /(?:o)$/.test(last) && /^(?:tomato|potato|mango|avocado)$/.test(last) ? `${last}es` : `${last}s`
  return [...words.slice(0, -1), plural].join(' ')
}

export function lineText(line: TextLine): string {
  const amount = line.display.trim()
  const text = amount ? `${amount} ${nameFor(line)}` : nameFor(line)
  return line.optional ? `${text} (optional)` : text
}

/** The text of a projection, one line per item, no trailing newline. */
export function listToText(projection: Pick<ShoppingProjection, 'items'>): string {
  return projection.items.map(lineText).join('\n')
}

/** The number of lines `listToText` writes. */
export const lineCount = (projection: Pick<ShoppingProjection, 'items'>): number => projection.items.length
