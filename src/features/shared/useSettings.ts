// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Settings as a shared, live value: one store for the app, so a toggle in You reaches Cook at once. */
import { useCallback, useSyncExternalStore } from 'react'
import type { Settings } from '../../data/types'
import { useRepos } from '../../app/_db'
import { getSettingsSnapshot, publishSettings, subscribeSettings } from './settingsStore'

export function useSettings(): { settings: Settings; save(patch: Partial<Settings>): Promise<void> } {
  const repos = useRepos()
  const settings = useSyncExternalStore(subscribeSettings, getSettingsSnapshot)
  const save = useCallback(
    async (patch: Partial<Settings>) => {
      publishSettings(await repos.profile.saveSettings(patch))
    },
    [repos],
  )
  return { settings, save }
}
