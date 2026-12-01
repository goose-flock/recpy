// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FLOCK_PACKAGES } from '@goose/flock-events'

/** The flock-link config plugin, run on app.json's own options: what the generated manifest holds for Recpy's links. */
const plugin = createRequire(import.meta.url)('@goose/flock-link/plugin') as {
  normalizeOptions: (o: unknown) => unknown
  applyManifest: (m: unknown, o: unknown, id: string) => { manifest: Record<string, any> }
}
type Plugin = [string, Record<string, unknown>]
const appJson = JSON.parse(readFileSync(new URL('../../../app.json', import.meta.url), 'utf8')) as { expo: { plugins: (string | Plugin)[] } }
const options = (appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === '@goose/flock-link') as Plugin)[1]

describe('app.json flock-link', () => {
  const m = plugin.applyManifest({ manifest: { application: [{}] } }, plugin.normalizeOptions(options), 'eu.gooseapps.flock.recpy').manifest
  const queried = (m.queries[0].package as { $: { 'android:name': string } }[]).map((p) => p.$['android:name'])
  const permissions = (m['uses-permission'] as { $: { 'android:name': string } }[]).map((p) => p.$['android:name'])

  it.each(['pantri', 'nibbl'] as const)('sees %s and holds its FLOCK_LINK permission', (app) => {
    expect(queried).toContain(FLOCK_PACKAGES[app])
    expect(permissions).toContain(`${FLOCK_PACKAGES[app]}.permission.FLOCK_LINK`)
  })

  it('is a sender only', () => {
    expect(m.permission).toBeUndefined()
    expect(m.application[0].provider).toBeUndefined()
  })
})
