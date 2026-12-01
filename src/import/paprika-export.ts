// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Export a library as a `.paprikarecipes` file. Recpy's own export is a Paprika file, so it is also
 * the restore path: `importPaprika` reads it back. Pure: the zip and gzip writer is injected (fflate on the phone).
 *
 * Format: a zip with one `<name>.paprikarecipe` entry per recipe, each a gzip of one JSON document. Written: `uid` (the
 * recipe id, so a re-import is idempotent), name, servings, times, ingredients (raw lines, group headings as `Heading:`
 * lines), directions (one step per line), notes, rating, source URL, categories (the tags), nutrition text and the photo.
 * Not written: cook history, plans, step sections (Paprika has none).
 */
import type { DeclaredNutrition } from './types'
import { headingText, isIngredientHeading } from './ingredient-line'
import type { Recipe } from '../data/types'

export interface ExportCodec {
  gzip(data: Uint8Array): Uint8Array
  /** A zip archive of the named entries. */
  zip(entries: Record<string, Uint8Array>): Uint8Array
}

const enc = new TextEncoder()

const minutesText = (sec: number | null): string => {
  if (!sec) return ''
  const m = Math.max(1, Math.round(sec / 60))
  return m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`
}

function nutritionText(n: DeclaredNutrition | null): string {
  if (!n) return ''
  const parts: string[] = []
  if (n.kcal !== null) parts.push(`Calories: ${n.kcal}`)
  if (n.proteinG !== null) parts.push(`Protein: ${n.proteinG} g`)
  if (n.carbG !== null) parts.push(`Carbohydrates: ${n.carbG} g`)
  if (n.fatG !== null) parts.push(`Total Fat: ${n.fatG} g`)
  if (n.fiberG !== null) parts.push(`Fiber: ${n.fiberG} g`)
  if (n.sugarG !== null) parts.push(`Sugars: ${n.sugarG} g`)
  if (n.sodiumMg !== null) parts.push(`Sodium: ${n.sodiumMg} mg`)
  return parts.join('; ')
}

function headingLine(group: string): string {
  const line = `${group.replace(/:\s*$/, '')}:`
  return isIngredientHeading(line) && headingText(line) === group.replace(/:\s*$/, '') ? line : `For the ${group.replace(/:\s*$/, '')}:`
}

/** The JSON document of one recipe, as Paprika writes it. */
export function recipeToPaprika(r: Recipe, photoBase64: string | null = null): Record<string, unknown> {
  const lines: string[] = []
  let group: string | null = null
  for (const i of r.ingredients) {
    if (i.group !== group) {
      group = i.group
      if (group) lines.push(headingLine(group))
    }
    lines.push(i.raw)
  }
  const remote = r.imageUrl && /^https?:/i.test(r.imageUrl) ? r.imageUrl : ''
  return {
    uid: r.id,
    name: r.title,
    description: r.description ?? '',
    servings: r.yieldLabel && r.yieldLabel !== 'servings' ? `${r.servings} ${r.yieldLabel}` : String(r.servings),
    prep_time: minutesText(r.prepSec),
    cook_time: minutesText(r.cookSec),
    total_time: minutesText(r.totalSec),
    ingredients: lines.join('\n'),
    directions: r.steps.map((s) => s.instruction).join('\n'),
    notes: r.notes ?? '',
    rating: r.rating ?? 0,
    source: r.author ?? '',
    source_url: r.sourceUrl ?? '',
    categories: r.tags,
    nutritional_info: nutritionText(r.nutrition),
    image_url: remote,
    photo_data: photoBase64 ?? '',
  }
}

const safeName = (title: string, used: Set<string>): string => {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Recipe'
  let name = base
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`
  used.add(name.toLowerCase())
  return name
}

/**
 * The `.paprikarecipes` bytes for `recipes`. `images` maps a recipe id to its photo as base64 (the caller reads the
 * stored picture files); recipes without one are written without a photo.
 */
export function exportPaprika(recipes: readonly Recipe[], images: ReadonlyMap<string, string> | Record<string, string>, codec: ExportCodec): Uint8Array {
  const get = (id: string): string | null => (images instanceof Map ? images.get(id) : (images as Record<string, string>)[id]) ?? null
  const used = new Set<string>()
  const entries: Record<string, Uint8Array> = {}
  for (const r of recipes) {
    const json = JSON.stringify(recipeToPaprika(r, get(r.id)))
    entries[`${safeName(r.title, used)}.paprikarecipe`] = codec.gzip(enc.encode(json))
  }
  return codec.zip(entries)
}

/** Today's file name: `Recpy-2026-11-20.paprikarecipes`. */
export const exportFileName = (day: string): string => `Recpy-${day}.paprikarecipes`
