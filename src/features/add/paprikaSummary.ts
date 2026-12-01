// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** "23 recipes · 2 already here · 1 couldn't be read". Pure. */
export interface PaprikaCounts {
  /** Recipes read from the file. */
  recipes: number
  /** Of those, already in the library. */
  already: number
  /** Entries in the file that could not be read. */
  unreadable: number
}

export function paprikaSummary(c: PaprikaCounts): string {
  const parts = [`${c.recipes} ${c.recipes === 1 ? 'recipe' : 'recipes'}`]
  if (c.already > 0) parts.push(`${c.already} already here`)
  if (c.unreadable > 0) parts.push(`${c.unreadable} couldn’t be read`)
  return parts.join(' · ')
}

/** The slab result: `21 recipes`, or `1 recipe`. */
export function paprikaSaveLabel(n: number): string {
  return `${n} ${n === 1 ? 'recipe' : 'recipes'}`
}
