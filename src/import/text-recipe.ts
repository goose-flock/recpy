// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Pasted plain text: a title, an Ingredients block and a Directions / Method block. */
import { collapse } from '../lib/text'
import { parseIngredientBlock } from './ingredient-line'
import { parseDurationText, parseYield } from './schema-recipe'
import { detectTimers, splitInstructionText } from './steps'
import { emptyRecipe, type ImportedRecipe } from './types'

const ING_HEAD = /^\s*(?:ingredients?|what you(?:'|’)ll need|you will need)\s*:?\s*$/i
const DIR_HEAD = /^\s*(?:directions?|instructions?|method|steps?|preparation|how to make it)\s*:?\s*$/i

export function importRecipeFromText(text: string): ImportedRecipe | null {
  const lines = text.replace(/\r/g, '').split('\n')
  const ing = lines.findIndex((l) => ING_HEAD.test(l))
  const dir = lines.findIndex((l, i) => i > ing && DIR_HEAD.test(l))
  if (ing < 0 || dir < 0) return null
  const r = emptyRecipe('text')
  const head = lines.slice(0, ing).map(collapse).filter(Boolean)
  r.title = head[0] ?? ''
  for (const h of head.slice(1)) {
    const y = /^(?:serves|servings?|makes|yield)\s*:?\s*(.+)$/i.exec(h)
    if (y) {
      const p = parseYield(y[1])
      r.servings = p.servings
      r.servingsMax = p.servingsMax
      r.yieldLabel = p.label
    }
    const t = /^(?:total|prep|cook)\s*time\s*:?\s*(.+)$/i.exec(h)
    if (t) r.totalSec = parseDurationText(t[1])
  }
  for (const g of parseIngredientBlock(lines.slice(ing + 1, dir))) for (const p of g.lines) r.ingredients.push({ group: g.heading, parsed: p })
  r.steps = splitInstructionText(lines.slice(dir + 1).join('\n')).map((t) => ({ section: null, text: t, timers: detectTimers(t) }))
  if (!r.title) r.warnings.push('no title')
  if (r.ingredients.length === 0) r.warnings.push('no ingredients')
  if (r.steps.length === 0) r.warnings.push('no steps')
  return r
}
