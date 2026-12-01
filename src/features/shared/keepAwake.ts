// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Keep the screen on while Cook is focused. Native seam (expo-keep-awake also has a web Wake Lock path). */
import { useEffect } from 'react'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'

const TAG = 'recpy-cook'

export function useCookKeepAwake(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    void activateKeepAwakeAsync(TAG).catch(() => {})
    return () => {
      void deactivateKeepAwake(TAG).catch(() => {})
    }
  }, [enabled])
}
