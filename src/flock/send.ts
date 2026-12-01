// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Send the week's shopping lines to Pantri. Pure core: the repositories and the link come in as arguments. */
import type { Repos } from '../data/repo'
import { shoppingForDays } from '../features/week/weekData'
import type { PantriLink } from './link.types'
import { buildPantriAddItems } from './pantri'

export type SendResult = 'sent' | 'not_installed' | 'rejected' | 'empty' | 'too-many'

/** `skipped` is how many lines were left out because Pantri would refuse them (quantity 0, empty name). */
export interface SendOutcome {
  status: SendResult
  skipped: number
}

/**
 * `days` are the slab's days (`model.shopDays`), so Pantri gets the same lines the slab counts and shares.
 */
export async function sendWeekToPantri(
  deps: { repos: Repos; link: PantriLink },
  o: { weekStart: string; days: readonly string[]; today: string; now: number },
): Promise<SendOutcome> {
  if (!(await deps.link.installed())) return { status: 'not_installed', skipped: 0 }
  const plan = await deps.repos.plans.getWeek(o.weekStart)
  if (!plan) return { status: 'empty', skipped: 0 }
  const projection = await shoppingForDays(deps.repos, o.weekStart, o.days, o.today)
  const built = buildPantriAddItems({ projection, planId: plan.id, weekStart: o.weekStart, issuedAt: o.now })
  if (!built.ok) return { status: built.reason === 'too-many' ? 'too-many' : built.reason === 'empty' ? 'empty' : 'rejected', skipped: built.skipped }
  const res = await deps.link.send(JSON.stringify(built.event))
  return { status: res === 'delivered' ? 'sent' : res, skipped: built.skipped }
}
