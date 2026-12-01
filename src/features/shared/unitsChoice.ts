// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The units toggle is remembered per recipe for the app run (in memory only). */
import type { UnitsMode } from './units'

const choices = new Map<string, UnitsMode>()

export function get(recipeId: string): UnitsMode {
  return choices.get(recipeId) ?? 'written'
}

export function set(recipeId: string, mode: UnitsMode): void {
  if (mode === 'written') choices.delete(recipeId)
  else choices.set(recipeId, mode)
}

/** Tests and "Delete everything". */
export function clear(): void {
  choices.clear()
}
