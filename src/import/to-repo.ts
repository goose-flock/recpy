// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Adapter from ImportedRecipe[] to the repositories. Idempotent: importing the same file twice creates nothing new. */
import type { Repos } from '../data/repo'
import type { ImportedRecipe } from './types'

export interface ImportSummary {
  created: number
  skipped: number
  failed: number
  /** Photos embedded in the file; the app writes them to storage and sets the image path. */
  images: Array<{ recipeId: string; base64: string }>
  recipeIds: string[]
  warnings: string[]
}

export async function importRecipes(repos: Pick<Repos, 'recipes'>, recipes: ImportedRecipe[], warnings: string[] = []): Promise<ImportSummary> {
  const out: ImportSummary = { created: 0, skipped: 0, failed: 0, images: [], recipeIds: [], warnings: [...warnings] }
  for (const r of recipes) {
    try {
      if (!r.title.trim()) {
        out.failed++
        out.warnings.push('skipped a recipe with no title')
        continue
      }
      const dup = await repos.recipes.findImported(r.source, r.externalId, r.sourceUrl, r.title)
      if (dup) {
        out.skipped++
        out.recipeIds.push(dup)
        continue
      }
      const rec = await repos.recipes.create({
        title: r.title, description: r.description, source: r.source, sourceUrl: r.sourceUrl, externalId: r.externalId, imageUrl: r.imageUrl,
        author: r.author, cuisine: r.cuisine[0] ?? null, category: r.category[0] ?? null, servings: r.servings ?? 4, servingsMax: r.servingsMax,
        yieldLabel: r.yieldLabel, prepSec: r.prepSec, cookSec: r.cookSec, totalSec: r.totalSec, nutrition: r.nutrition,
        tags: [...r.tags, ...r.cuisine.map((c) => c.toLowerCase())], notes: r.notes, rating: r.rating,
        ingredients: r.ingredients.map((i) => ({ group: i.group, parsed: i.parsed })),
        steps: r.steps.map((s) => ({ text: s.text, section: s.section, timers: s.timers })),
      })
      out.created++
      out.recipeIds.push(rec.id)
      if (r.servings === null) out.warnings.push(`"${r.title}": no yield on the page, assumed 4 servings`)
      if (r.imageBase64) out.images.push({ recipeId: rec.id, base64: r.imageBase64 })
    } catch (e) {
      out.failed++
      out.warnings.push(`"${r.title}": ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return out
}
