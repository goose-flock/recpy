// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { ParsedIngredient } from './ingredient-line'

export type ImportSource = 'jsonld' | 'microdata' | 'paprika' | 'text'

export interface StepTimer {
  label: string
  /** The lower bound for "25-30 minutes". */
  seconds: number
  secondsMax: number | null
}

export interface ImportedStep {
  section: string | null
  text: string
  timers: StepTimer[]
}

export interface ImportedIngredient {
  group: string | null
  parsed: ParsedIngredient
}

/** Nutrition as the page declares it. Per serving, as schema.org defines it. */
export interface DeclaredNutrition {
  kcal: number | null
  proteinG: number | null
  carbG: number | null
  fatG: number | null
  fiberG: number | null
  sugarG: number | null
  sodiumMg: number | null
  servingSize: string | null
}

export interface ImportedRecipe {
  source: ImportSource
  sourceUrl: string | null
  /** Stable id from the source (Paprika uid), used for idempotent re-import. */
  externalId: string | null
  title: string
  description: string | null
  imageUrl: string | null
  /** Image bytes embedded in the file (Paprika), base64, not decoded here. */
  imageBase64: string | null
  author: string | null
  cuisine: string[]
  category: string[]
  tags: string[]
  /** Yield as a number of servings (low end of a range). Null when the page does not say. */
  servings: number | null
  servingsMax: number | null
  /** What the yield counts: "servings", "cookies". */
  yieldLabel: string | null
  prepSec: number | null
  cookSec: number | null
  totalSec: number | null
  ingredients: ImportedIngredient[]
  steps: ImportedStep[]
  nutrition: DeclaredNutrition | null
  /** The user's own 0..5 rating when the source has one (Paprika). */
  rating: number | null
  notes: string | null
  warnings: string[]
}

export interface ImportResult {
  recipes: ImportedRecipe[]
  warnings: string[]
}

export function emptyRecipe(source: ImportSource): ImportedRecipe {
  return {
    source, sourceUrl: null, externalId: null, title: '', description: null, imageUrl: null, imageBase64: null,
    author: null, cuisine: [], category: [], tags: [], servings: null, servingsMax: null, yieldLabel: null,
    prepSec: null, cookSec: null, totalSec: null, ingredients: [], steps: [], nutrition: null, rating: null,
    notes: null, warnings: [],
  }
}
