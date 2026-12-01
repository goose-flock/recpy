// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { validateMealCooked } from '@goose/flock-events'
import { setup } from '../../data/__tests__/helpers'
import type { PantriLink, PantriSend } from '../link.types'
import { logCookInNibbl } from '../nibbl'

async function world() {
  const t = await setup()
  const r = await t.repos.recipes.create({ title: 'Rice', servings: 2, ingredients: [{ line: '200 g rice' }], steps: [{ text: 'x' }], nutrition: { kcal: 500, proteinG: 10, carbG: 90, fatG: 5, fiberG: null, sugarG: null, sodiumMg: null, servingSize: null } })
  const s = await t.repos.cook.start({ recipeId: r.id })
  return { repos: t.repos, sessionId: s.id }
}
function fakeLink(installed: boolean, result: PantriSend = 'delivered') {
  const sent: string[] = []
  const link: PantriLink = { installed: async () => installed, send: async (j) => (sent.push(j), result) }
  return { link, sent }
}

describe('logCookInNibbl', () => {
  it('sends one serving as a valid recpy.meal_cooked with its range', async () => {
    const { repos, sessionId } = await world()
    const { link, sent } = fakeLink(true)
    expect(await logCookInNibbl({ repos, link, done: new Set() }, { sessionId, now: 10 })).toBe('sent')
    expect(sent).toHaveLength(1)
    const v = validateMealCooked(JSON.parse(sent[0]))
    expect(v.ok).toBe(true)
    if (!v.ok) return
    expect(v.event).toMatchObject({ sourceRef: `recpy:cook:${sessionId}`, servingsEaten: 1, source: 'recpy' })
    expect(v.event.portion.kcal).toBe(500)
    expect(v.event.uncertainty.kcalLow).toBeLessThan(500)
    expect(v.event.uncertainty.kcalHigh).toBeGreaterThan(500)
  })
  it('sends nothing when Nibbl is not installed', async () => {
    const { repos, sessionId } = await world()
    const { link, sent } = fakeLink(false)
    expect(await logCookInNibbl({ repos, link, done: new Set() }, { sessionId, now: 10 })).toBe('not_installed')
    expect(sent).toEqual([])
  })
  it('never sends twice for one cook', async () => {
    const { repos, sessionId } = await world()
    const { link, sent } = fakeLink(true)
    const done = new Set<string>()
    const [a, b] = await Promise.all([logCookInNibbl({ repos, link, done }, { sessionId, now: 10 }), logCookInNibbl({ repos, link, done }, { sessionId, now: 11 })])
    expect([a, b].sort()).toEqual(['already', 'sent'])
    expect(await logCookInNibbl({ repos, link, done }, { sessionId, now: 12 })).toBe('already')
    expect(sent).toHaveLength(1)
  })
  it('lets a rejected send be tried again', async () => {
    const { repos, sessionId } = await world()
    const bad = fakeLink(true, 'rejected')
    const done = new Set<string>()
    expect(await logCookInNibbl({ repos, link: bad.link, done }, { sessionId, now: 1 })).toBe('rejected')
    const good = fakeLink(true)
    expect(await logCookInNibbl({ repos, link: good.link, done }, { sessionId, now: 2 })).toBe('sent')
  })
})
