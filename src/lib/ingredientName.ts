// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Tidy an ingredient's name for the shopping list: stray brackets and commas out, size words out ("medium", "large"),
 * preparation words ("finely chopped", "deseeded and minced", "to serve") moved to a note, and a count word glued to
 * the name ("cloves garlic", "garlic cloves") turned into the unit. Pure; never throws.
 */
import { lookupUnit } from './units'

const SIZE = new Set(['small', 'medium', 'large', 'big', 'jumbo'])
const ADVERB = new Set(['finely', 'roughly', 'coarsely', 'thinly', 'thickly', 'freshly', 'lightly'])
const PREP = new Set([
  'chopped', 'minced', 'diced', 'sliced', 'grated', 'deseeded', 'seeded', 'peeled', 'shredded', 'cubed', 'halved', 'trimmed', 'crushed',
  'rinsed', 'drained', 'melted', 'softened', 'sifted', 'beaten', 'mashed', 'torn',
])
const GLUE = new Set(['and', '&', 'or', 'to', 'serve', 'serving', 'for'])
/** In front of "cloves" these make it the spice ("ground cloves"), not a count of garlic. */
const SPICE_FORM = new Set(['ground', 'whole', 'dried', 'powdered'])
const COUNT_WORDS = new Set(['clove', 'cloves', 'head', 'heads', 'stalk', 'stalks', 'sprig', 'sprigs', 'bunch', 'bunches'])

export interface CleanName {
  name: string
  /** Preparation words taken out of the name, in the order written; null when there were none. */
  prep: string | null
  /** A unit read from a count word in the name ("cloves garlic" -> clove); null otherwise. */
  unit: string | null
}

export function cleanIngredientName(item: string, opts: { keepSize?: boolean } = {}): CleanName {
  const tokens = item.replace(/[()[\]{}]/g, ' ').split(/[\s,;]+/).filter((t) => /[\p{L}\p{N}&]/u.test(t))
  if (tokens.length === 0) return { name: '', prep: null, unit: null }
  let words = [...tokens]
  // size words go; with keepSize they stay unless a count word follows them ("medium cloves garlic")
  while (words.length > 1 && (SIZE.has(words[0].toLowerCase()) || (words[0].toLowerCase() === 'extra' && SIZE.has(words[1]?.toLowerCase()))) && (!opts.keepSize || COUNT_WORDS.has(words[1].toLowerCase()))) words = words.slice(1)

  // trailing preparation: the tail made only of prep, adverb and joining words, with at least one real prep word in it
  let prep: string | null = null
  let i = words.length
  let real = false
  while (i > 1) {
    const w = words[i - 1].toLowerCase()
    if (!(PREP.has(w) || ADVERB.has(w) || GLUE.has(w))) break
    if (PREP.has(w) || w === 'serve' || w === 'serving') real = true
    i--
  }
  // a tail may not start with a joining word ("salt and pepper" has no prep)
  while (i < words.length && GLUE.has(words[i].toLowerCase()) && !['to', 'for'].includes(words[i].toLowerCase())) i++
  if (real && i < words.length && i > 0) {
    prep = words.slice(i).join(' ').toLowerCase()
    words = words.slice(0, i)
  }

  let unit: string | null = null
  if (words.length >= 2) {
    const first = words[0].toLowerCase()
    const last = words[words.length - 1].toLowerCase()
    if (COUNT_WORDS.has(first)) {
      unit = lookupUnit(first)?.id ?? null
      words = words.slice(1)
      if (words[0]?.toLowerCase() === 'of' && words.length > 1) words = words.slice(1)
    } else if (COUNT_WORDS.has(last) && words.length === 2 && !SPICE_FORM.has(first)) {
      unit = lookupUnit(last)?.id ?? null
      words = words.slice(0, -1)
    }
  }
  return { name: words.join(' '), prep, unit }
}
