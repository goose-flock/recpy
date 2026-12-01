// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The one event Recpy can build for another app: `recpy.meal_cooked` for Nibbl. Its contract lives in
 * `@goose/flock-events`; this is the only place Recpy fills it in. `src/flock/nibbl.ts` sends it (the Pantri list
 * is `src/flock/pantri.ts`). Pure.
 *
 * The id is the same for the same content, so a receiver can ignore a re-send.
 */
import { contentId, EVENT_MEAL_COOKED, RECPY_SOURCE, type MealCookedEvent } from '@goose/flock-events'
import type { MacroEstimate } from './macros'

export interface MealCookedInput {
  sourceRef: string
  title: string
  estimate: MacroEstimate
  recipeServings: number
  eatenAt: number
  meal?: MealCookedEvent['meal']
  issuedAt: number
}

export function buildMealCooked(input: MealCookedInput): MealCookedEvent {
  const e = input.estimate
  const body = { sourceRef: input.sourceRef, recipeId: e.recipeId, servingsEaten: e.servingsEaten, portion: e.portion }
  return {
    v: 1, type: EVENT_MEAL_COOKED, source: RECPY_SOURCE, id: contentId(JSON.stringify(body)), issuedAt: input.issuedAt, sourceRef: input.sourceRef,
    recipeId: e.recipeId, title: input.title, eatenAt: input.eatenAt, meal: input.meal ?? 'dinner', servingsEaten: e.servingsEaten,
    recipeServings: input.recipeServings, perServing: e.perServing, portion: e.portion, uncertainty: e.uncertainty,
    suggest: { kcal: e.portion.kcal, kcalLow: e.uncertainty.kcalLow, kcalHigh: e.uncertainty.kcalHigh, prefill: e.uncertainty.confidence !== 'none' },
  }
}
