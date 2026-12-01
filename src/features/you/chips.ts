// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The free chips of You → Food (allergens and dislikes): add a word, remove a word. Pure. */

export const DIETS = ['vegetarian', 'vegan', 'pescatarian', 'gluten-free'] as const

/** Add one or several comma-separated words, lower-cased, no duplicates, no blanks. */
export function addChip(values: readonly string[], text: string): string[] {
  const next = [...values]
  for (const raw of text.split(',')) {
    const w = raw.replace(/\s+/g, ' ').trim().toLowerCase()
    if (w && !next.includes(w)) next.push(w)
  }
  return next
}

export const removeChip = (values: readonly string[], word: string): string[] => values.filter((v) => v !== word)
