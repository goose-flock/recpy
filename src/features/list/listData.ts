// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The shopping list's data: the saved list for a week, refreshed from the plan, and what changes it. */
import type { Repos } from '../../data/repo'
import type { SavedList } from '../../data/repo/shopping'
import { aisleFor } from '../../lib/foods'
import { shoppingForDays } from '../week/weekData'

/**
 * The week's list for `days` (the slab's days), merged from the planned dinners and saved, so ticks and by-hand lines
 * carry over from the last visit. Null when the week has no plan yet.
 */
export async function openList(repos: Repos, o: { weekStart: string; days: readonly string[]; today: string }): Promise<SavedList | null> {
  const plan = await repos.plans.getWeek(o.weekStart)
  if (!plan) return null
  const projection = await shoppingForDays(repos, o.weekStart, o.days, o.today)
  return repos.shopping.saveProjection(projection, { name: `Shopping, week of ${o.weekStart}`, planId: plan.id })
}

/** Add a line by hand; its aisle is Recpy's own when the name is a known food ("milk" goes with the dairy), else Other. Blank text adds nothing. */
export async function addByHand(repos: Repos, listId: string, text: string): Promise<boolean> {
  const name = text.trim().replace(/\s+/g, ' ')
  if (!name) return false
  const overrides = await repos.profile.aisleOverrides()
  // only a sure match picks the aisle; a guess from a keyword ("kitchen roll" is not bread) goes under Other
  const found = aisleFor(name, overrides)
  await repos.shopping.addManual(listId, name, found.match === 'table' ? found.aisle : 'Other')
  return true
}
