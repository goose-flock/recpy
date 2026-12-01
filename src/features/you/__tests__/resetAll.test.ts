// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it, vi } from 'vitest'
import { PANCAKES, setup } from '../../../data/__tests__/helpers'
import { SYNC_TABLES } from '../../../data/repo/base'
import { shoppingForWeek } from '../../../plan/service'
import { resetAll } from '../resetAll'

async function fillEverything() {
  const t = await setup()
  const { repos } = t
  const rec = await repos.recipes.create(PANCAKES)
  await repos.recipes.addNote(rec.id, 'good')
  await repos.pantry.addFromLine('2 chicken breasts', { location: 'fridge', useSoon: true, expiresOn: '2026-11-22' })
  const plan = await repos.plans.ensureWeek('2026-11-16', 2)
  await repos.plans.setEntry(plan.id, { day: '2026-11-21', recipeId: rec.id, servings: 2, locked: true })
  const session = await repos.cook.start({ recipeId: rec.id })
  await repos.cook.startTimer({ sessionId: session.id, label: 'Simmer', durationSec: 600 })
  await repos.profile.saveProfile({ diets: ['vegetarian'] })
  await repos.profile.saveSettings({ keepAwake: false })
  await repos.profile.setAisle('quinoa', 'Pantry')
  await shoppingForWeek(repos, '2026-11-16', { today: '2026-11-20', save: true })
  return { ...t, rec }
}

const count = async (db: Awaited<ReturnType<typeof setup>>['db'], table: string): Promise<number> => (await db.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`))!.n

describe('resetAll', () => {
  it('leaves every SYNC_TABLES table empty and the schema version where it was', async () => {
    const { db } = await fillEverything()
    for (const t of ['recipe', 'recipe_ingredient', 'recipe_step', 'recipe_tag', 'recipe_note', 'pantry_item', 'meal_plan', 'meal_plan_entry', 'cook_session', 'cook_session_step', 'cook_timer', 'profile', 'setting', 'shopping_list', 'shopping_list_item', 'item_aisle']) {
      expect(await count(db, t), `${t} was filled`).toBeGreaterThan(0)
    }
    const version = await db.get('PRAGMA user_version')
    await resetAll(db, { alerts: { sync: () => {} }, files: { clearImages: async () => {} } })
    for (const t of SYNC_TABLES) expect(await count(db, t), t).toBe(0)
    expect(await db.get('PRAGMA user_version')).toEqual(version)
  })
  it('clears the timer alerts first and then the picture folder', async () => {
    const { db } = await fillEverything()
    const order: string[] = []
    await resetAll(db, {
      alerts: { sync: vi.fn((cards: readonly unknown[]) => void order.push(`sync:${cards.length}`)) },
      files: { clearImages: async () => void order.push('images') },
      now: 5,
    })
    expect(order).toEqual(['sync:0', 'images'])
  })
  it('works on an empty database, and the app can be used again afterwards', async () => {
    const { db, repos } = await setup()
    await resetAll(db, { alerts: { sync: () => {} }, files: { clearImages: async () => {} } })
    const r = await repos.recipes.create(PANCAKES)
    expect((await repos.recipes.get(r.id))?.title).toBe('Fluffy Pancakes')
    expect((await repos.profile.getSettings()).keepAwake).toBe(true)
  })
})
