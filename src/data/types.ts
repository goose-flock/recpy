// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Domain types returned by the repositories (camelCase; rows are snake_case). */
import type { Measure } from '../import/ingredient-line'
import { DEFAULT_LOOK, type Look } from '../lib/look'
import type { DeclaredNutrition, StepTimer } from '../import/types'

export type { DeclaredNutrition, StepTimer, Measure }

export interface RecipeIngredient {
  id: string
  position: number
  group: string | null
  raw: string
  quantity: number | null
  quantityMax: number | null
  unit: string | null
  item: string
  itemKey: string
  prep: string | null
  note: string | null
  optional: boolean
  package: Measure | null
  confidence: number
}

export interface RecipeStep {
  id: string
  position: number
  section: string | null
  instruction: string
  timers: StepTimer[]
}

export interface RecipeSummary {
  id: string
  title: string
  description: string | null
  source: string
  sourceUrl: string | null
  imageUrl: string | null
  cuisine: string | null
  category: string | null
  servings: number
  prepSec: number | null
  cookSec: number | null
  totalSec: number | null
  difficulty: string | null
  rating: number | null
  favorite: boolean
  wouldCookAgain: boolean | null
  lastCookedAt: number | null
  cookCount: number
  tags: string[]
  updatedAt: number
}

export interface Recipe extends RecipeSummary {
  author: string | null
  servingsMax: number | null
  yieldLabel: string | null
  nutrition: DeclaredNutrition | null
  equipment: string[]
  notes: string | null
  ingredients: RecipeIngredient[]
  steps: RecipeStep[]
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export type EntryStatus = 'planned' | 'cooked' | 'skipped'

export interface PlanEntry {
  id: string
  planId: string
  day: string
  slot: MealSlot
  recipeId: string | null
  title: string | null
  servings: number
  locked: boolean
  status: EntryStatus
  reasons: string[]
  cookSessionId: string | null
}

export interface MealPlan {
  id: string
  weekStart: string
  name: string | null
  defaultServings: number
  entries: PlanEntry[]
}

export interface PantryItem {
  id: string
  name: string
  itemKey: string
  quantity: number | null
  unit: string | null
  location: 'fridge' | 'freezer' | 'pantry'
  expiresOn: string | null
  useSoon: boolean
  note: string | null
}

export type CookPhase = 'prep' | 'cooking' | 'finished' | 'abandoned'

export interface CookSession {
  id: string
  recipeId: string
  entryId: string | null
  startedAt: number
  completedAt: number | null
  servings: number
  phase: CookPhase
  currentStep: number
  rating: number | null
  wouldCookAgain: boolean | null
  substitutions: Array<{ original: string; replacement: string }>
  skipped: Array<{ what: string; reason?: string }>
  notes: string | null
  steps: Array<{ position: number; doneAt: number | null; skipped: boolean }>
}

export type TimerStatus = 'running' | 'paused' | 'done' | 'cancelled'

export interface CookTimer {
  id: string
  sessionId: string | null
  stepPosition: number | null
  label: string
  durationSec: number
  status: TimerStatus
  startedAt: number
  endsAt: number | null
  remainingSec: number | null
}

export interface Profile {
  name: string | null
  householdSize: number
  diets: string[]
  allergens: string[]
  dislikes: string[]
  equipment: string[]
  /** -2 (avoid) .. 2 (love) per cuisine. */
  cuisines: Record<string, number>
}

export interface Settings {
  unitSystem: 'metric' | 'us'
  /** 0 = Sunday, 1 = Monday. */
  weekStartsOn: 0 | 1
  defaultServings: number
  /** Leave salt, water and cooking oil off the shopping list. */
  assumeStaples: boolean
  keepAwake: boolean
  timerNotification: boolean
  haptics: boolean
  syncEnabled: boolean
  /** Black, Paper, or like the phone. Stored under the key `flock.look`. */
  look: Look
}

export const DEFAULT_SETTINGS: Settings = {
  unitSystem: 'metric',
  weekStartsOn: 1,
  defaultServings: 2,
  assumeStaples: true,
  keepAwake: true,
  timerNotification: true,
  haptics: true,
  syncEnabled: false,
  look: DEFAULT_LOOK,
}
