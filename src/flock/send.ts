// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Send the week's shopping lines to Pantri. Pure core: the repositories and the link come in as arguments. */
import type { Repos } from '../data/repo'
import { openList } from '../features/list/listData'
import type { PantriLink } from './link.types'
import type { Aisle } from '../lib/foods'
import { buildPantriAddItems, type PantriLine } from './pantri'

export type SendResult = 'sent' | 'not_installed' | 'rejected' | 'empty' | 'too-many'

/** `skipped` is how many lines were left out because Pantri would refuse them (quantity 0, empty name). */
export interface SendOutcome {
  status: SendResult
  skipped: number
}

/**
 * `days` are the slab's days (`model.shopDays`). Pantri gets the list as the person sees it: what is still to buy, so
 * ticked and cleared lines stay home and lines added by hand go along.
 */
export async function sendWeekToPantri(
  deps: { repos: Repos; link: PantriLink },
  o: { weekStart: string; days: readonly string[]; today: string; now: number },
): Promise<SendOutcome> {
  if (!(await deps.link.installed())) return { status: 'not_installed', skipped: 0 }
  const plan = await deps.repos.plans.getWeek(o.weekStart)
  if (!plan) return { status: 'empty', skipped: 0 }
  const list = await openList(deps.repos, { weekStart: o.weekStart, days: o.days, today: o.today })
  if (!list) return { status: 'empty', skipped: 0 }
  const items: PantriLine[] = list.items
    .filter((i) => !i.checked)
    .map((i) => ({
      name: i.name, quantity: i.quantity, unit: i.unit, aisle: i.aisle as Aisle, shelf: i.shelf,
      notes: i.note && !i.lineKey.startsWith('manual:') ? [i.note] : [], approximate: false, optional: i.optional,
    }))
  const built = buildPantriAddItems({ projection: { items }, planId: plan.id, weekStart: o.weekStart, issuedAt: o.now })
  if (!built.ok) return { status: built.reason === 'too-many' ? 'too-many' : built.reason === 'empty' ? 'empty' : 'rejected', skipped: built.skipped }
  const res = await deps.link.send(JSON.stringify(built.event))
  return { status: res === 'delivered' ? 'sent' : res, skipped: built.skipped }
}
