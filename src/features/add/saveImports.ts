// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Saving what Add found: the recipe goes in first, with no picture address (a remote picture
 * is never shown or stored); the picture is fetched afterwards in the background and set when it arrives. Any failure
 * leaves the recipe without a picture.
 */
import type { Repos } from '../../data/repo'
import { importRecipes, type ImportSummary } from '../../import/to-repo'
import type { ImportedRecipe } from '../../import/types'
import type { Files } from '../files/types'

export interface SavedImports {
  summary: ImportSummary
  /** Resolves when every picture has been tried. Screens do not wait for it. */
  imagesDone: Promise<void>
}

const isRemote = (u: string | null): u is string => !!u && /^https?:\/\//i.test(u)

export async function saveImported(repos: Repos, files: Files, recipes: readonly ImportedRecipe[], warnings: string[] = []): Promise<SavedImports> {
  const summary: ImportSummary = { created: 0, skipped: 0, failed: 0, images: [], recipeIds: [], warnings: [...warnings] }
  const jobs: Array<{ id: string; source: { url: string } | { base64: string } }> = []
  for (const r of recipes) {
    // one at a time, so each recipe's id is known for its picture
    const one = await importRecipes(repos, [{ ...r, imageUrl: null }])
    summary.created += one.created
    summary.skipped += one.skipped
    summary.failed += one.failed
    summary.recipeIds.push(...one.recipeIds)
    summary.warnings.push(...one.warnings)
    summary.images.push(...one.images)
    if (one.created !== 1) continue
    const id = one.recipeIds[0]
    if (r.imageBase64) jobs.push({ id, source: { base64: r.imageBase64 } })
    else if (isRemote(r.imageUrl)) jobs.push({ id, source: { url: r.imageUrl } })
  }
  const imagesDone = (async () => {
    for (const j of jobs) {
      try {
        const uri = await files.saveImage(j.id, j.source)
        if (uri) await repos.recipes.update(j.id, { imageUrl: uri })
      } catch {
        // a recipe without a picture is fine
      }
    }
  })()
  return { summary, imagesDone }
}
