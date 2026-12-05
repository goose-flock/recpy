// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { DEFAULT_LOOK, parseLook, schemeForLook } from '../../lib/look'
import { setup } from './helpers'

describe('the Look setting', () => {
  it('is Black on an install that never chose a look', async () => {
    const { repos, db } = await setup()
    expect(DEFAULT_LOOK).toBe('black')
    expect((await repos.profile.getSettings()).look).toBe('black')
    expect(await db.all("SELECT * FROM setting WHERE id='flock.look'")).toEqual([])
  })
  it('is stored locally under flock.look and read back', async () => {
    const { repos, db } = await setup()
    await repos.profile.saveSettings({ look: 'paper' })
    expect((await repos.profile.getSettings()).look).toBe('paper')
    const rows = await db.all("SELECT id, value FROM setting WHERE id='flock.look'")
    expect(rows).toEqual([{ id: 'flock.look', value: '"paper"' }])
    await repos.profile.saveSettings({ look: 'phone' })
    expect((await repos.profile.getSettings()).look).toBe('phone')
    expect(await db.all("SELECT id FROM setting WHERE id='look'")).toEqual([])
  })
  it('falls back to Black for a stored value that is not a look', async () => {
    const { repos, db } = await setup()
    await db.run("INSERT INTO setting (id, value, updated_at, deleted) VALUES ('flock.look', '\"neon\"', 1, 0)")
    expect((await repos.profile.getSettings()).look).toBe('black')
    expect(parseLook(undefined)).toBe('black')
  })
  it('maps to a colour scheme: Black dark, Paper light, Like phone follows the phone', () => {
    expect(schemeForLook('black')).toBe('dark')
    expect(schemeForLook('paper')).toBe('light')
    expect(schemeForLook('phone')).toBe('unspecified')
  })
})
