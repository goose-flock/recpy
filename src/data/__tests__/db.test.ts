// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { migrate } from '../db'
import { openMemoryDb } from '../testDb'
import { LATEST_VERSION, MIGRATIONS } from '../schema'

const tables = async (db: Awaited<ReturnType<typeof openMemoryDb>>) =>
  (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map((r) => r.name)

describe('migrations', () => {
  it('create the 16 tables and set the version', async () => {
    const db = await openMemoryDb()
    expect(await tables(db)).toEqual([
      'cook_session', 'cook_session_step', 'cook_timer', 'item_aisle', 'meal_plan', 'meal_plan_entry', 'pantry_item', 'profile', 'recipe',
      'recipe_ingredient', 'recipe_note', 'recipe_step', 'recipe_tag', 'setting', 'shopping_list', 'shopping_list_item',
    ])
    expect((await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(LATEST_VERSION)
  })
  it('are idempotent', async () => {
    const db = await openMemoryDb()
    expect(await migrate(db)).toBe(LATEST_VERSION)
    expect(await migrate(db)).toBe(LATEST_VERSION)
  })
  it('are numbered 1..n without gaps', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1))
  })
  it('give every table id, updated_at and deleted', async () => {
    const db = await openMemoryDb()
    for (const t of await tables(db)) {
      const cols = (await db.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name)
      expect(cols, t).toContain('id')
      expect(cols, t).toContain('updated_at')
      expect(cols, t).toContain('deleted')
    }
  })
  it('enforce foreign keys', async () => {
    const db = await openMemoryDb()
    await expect(db.run("INSERT INTO recipe_step (id, recipe_id, position, instruction, updated_at) VALUES ('s','nope',0,'x',1)")).rejects.toThrow()
  })
})

describe('transactions', () => {
  it('roll back on error and join when nested', async () => {
    const db = await openMemoryDb()
    await expect(
      db.transaction(async () => {
        await db.run("INSERT INTO setting (id, value, updated_at) VALUES ('a','1',1)")
        await db.transaction(async () => {
          await db.run("INSERT INTO setting (id, value, updated_at) VALUES ('b','2',1)")
        })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(await db.all('SELECT * FROM setting')).toEqual([])
    await db.transaction(async () => {
      await db.run("INSERT INTO setting (id, value, updated_at) VALUES ('c','3',1)")
    })
    expect(await db.all('SELECT * FROM setting')).toHaveLength(1)
  })
  it('serialise concurrent transactions', async () => {
    const db = await openMemoryDb()
    const order: string[] = []
    await Promise.all([
      db.transaction(async () => {
        order.push('a1')
        await Promise.resolve()
        order.push('a2')
      }),
      db.transaction(async () => {
        order.push('b1')
        order.push('b2')
      }),
    ])
    expect(order).toEqual(['a1', 'a2', 'b1', 'b2'])
  })
})
