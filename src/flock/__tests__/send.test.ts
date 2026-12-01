// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { validateActionApply } from '@goose/flock-events'
import { setup } from '../../data/__tests__/helpers'
import type { PantriLink, PantriSend } from '../link.types'
import { sendWeekToPantri } from '../send'

const WEEK = '2026-11-16'
const TODAY = '2026-11-20'

async function world() {
  const t = await setup()
  await t.repos.profile.saveSettings({ assumeStaples: false, unitSystem: 'metric' })
  const a = await t.repos.recipes.create({ title: 'A', servings: 2, ingredients: [{ line: '500 g flour' }], steps: [{ text: 'x' }] })
  const b = await t.repos.recipes.create({ title: 'B', servings: 2, ingredients: [{ line: '2 leeks' }], steps: [{ text: 'x' }] })
  const p = await t.repos.plans.ensureWeek(WEEK, 2)
  await t.repos.plans.setEntry(p.id, { day: '2026-11-21', recipeId: a.id, servings: 2, locked: true })
  await t.repos.plans.setEntry(p.id, { day: '2026-11-22', recipeId: b.id, servings: 2, locked: true })
  return t
}

function fakeLink(installed: boolean, result: PantriSend = 'delivered') {
  const sent: string[] = []
  const link: PantriLink = { installed: async () => installed, send: async (json) => (sent.push(json), result) }
  return { link, sent }
}

describe('sendWeekToPantri', () => {
  it('does nothing when Pantri is not installed', async () => {
    const { repos } = await world()
    const { link, sent } = fakeLink(false)
    expect((await sendWeekToPantri({ repos, link }, { weekStart: WEEK, days: ['2026-11-21'], today: TODAY, now: 1 })).status).toBe('not_installed')
    expect(sent).toEqual([])
  })
  it('sends the lines of the given days only', async () => {
    const { repos } = await world()
    const { link, sent } = fakeLink(true)
    expect((await sendWeekToPantri({ repos, link }, { weekStart: WEEK, days: ['2026-11-21'], today: TODAY, now: 1 })).status).toBe('sent')
    expect(sent).toHaveLength(1)
    const check = validateActionApply(JSON.parse(sent[0]), 'pantri.add_items')
    expect(check.ok).toBe(true)
    if (check.ok) expect((check.event.input as { items: Array<{ name: string }> }).items.map((i) => i.name)).toEqual(['Flour'])
  })
  it('reports a rejected send', async () => {
    const { repos } = await world()
    const { link } = fakeLink(true, 'rejected')
    expect((await sendWeekToPantri({ repos, link }, { weekStart: WEEK, days: ['2026-11-21', '2026-11-22'], today: TODAY, now: 1 })).status).toBe('rejected')
  })
  it('says empty when the days have no lines, and sends nothing', async () => {
    const { repos } = await world()
    const { link, sent } = fakeLink(true)
    expect((await sendWeekToPantri({ repos, link }, { weekStart: WEEK, days: [], today: TODAY, now: 1 })).status).toBe('empty')
    expect((await sendWeekToPantri({ repos, link }, { weekStart: '2030-01-07', days: ['2030-01-08'], today: TODAY, now: 1 })).status).toBe('empty')
    expect(sent).toEqual([])
  })
})
