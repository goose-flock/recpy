// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The cards for the open cook session, read from the database. No native import: tested directly. */
import type { Repos } from '../../data/repo'
import { buildCards } from './alertsCore'
import { acknowledgedTimers } from './timersState'
import type { TimerCard } from './timerTypes'

/** The cards at `now` (empty with no open session, or when its recipe is gone). */
export async function cardsFor(repos: Repos, now: number): Promise<TimerCard[]> {
  const session = await repos.cook.active()
  if (!session) return []
  const recipe = await repos.recipes.get(session.recipeId)
  if (!recipe) return []
  const timers = await repos.cook.sessionTimers(session.id)
  return buildCards({ recipeId: recipe.id, recipeTitle: recipe.title, steps: recipe.steps, timers, now, acknowledged: acknowledgedTimers() })
}
