// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * A step in a few words, for the slab and for Tonight's NOW / THEN lines: the first clause of the step,
 * cut at a whole word, with no dangling preposition.
 *
 * "Cut the chicken into bite-size pieces. Pat dry." -> "Cut the chicken"; with `first`: "First, cut the chicken".
 */

const MAX = 28
const DANGLING = new Set(['into', 'with', 'and', 'in', 'on', 'to', 'for', 'of', 'the', 'a'])

/** Lower-case the first letter, unless the word is an abbreviation ("BBQ") or starts with a digit. */
export function lowerFirst(s: string): string {
  if (!s) return s
  if (s.length > 1 && s[1] === s[1].toUpperCase() && s[1] !== s[1].toLowerCase()) return s
  return s[0].toLowerCase() + s.slice(1)
}

export function upperFirst(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

export function shortStep(text: string, opts: { first?: boolean } = {}): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (!flat) return ''
  // the first clause: up to the first comma, period or semicolon (a decimal point or a ratio like 1.5 is not a stop)
  const stop = flat.search(/[,;]|\.(?=\s|$)/)
  let clause = (stop === -1 ? flat : flat.slice(0, stop)).trim()
  if (clause.length > MAX) {
    // cut at the last whole word that fits, and leave no preposition (or lone number) hanging at the end
    const cut = clause[MAX] === ' ' ? clause.slice(0, MAX) : clause.slice(0, MAX).replace(/\s+\S*$/, '')
    const words = cut.trim().split(' ')
    while (words.length > 1 && (DANGLING.has(words[words.length - 1].toLowerCase()) || /^[\d.,/½¼¾⅓⅔⅛]+$/.test(words[words.length - 1]))) words.pop()
    clause = words.join(' ')
  }
  clause = clause.replace(/[\s:–—-]+$/, '')
  if (!clause) return ''
  return opts.first ? `First, ${lowerFirst(clause)}` : upperFirst(clause)
}
