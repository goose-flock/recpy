// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The import held between Add's preview and Edit (`EDIT FIRST ›` / `REVIEW FIRST ›`). Memory
 * only, one at a time: Edit with `?draft=1` reads it, saving through `importRecipes` keeps the source, URL and image,
 * and the draft is cleared afterwards.
 */
import type { ImportedRecipe } from '../../import/types'

let held: ImportedRecipe | null = null

export const draft = {
  hold(recipe: ImportedRecipe): void {
    held = recipe
  },
  get(): ImportedRecipe | null {
    return held
  },
  clear(): void {
    held = null
  },
}
