// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The live settings value, outside React so the boot code can seed it and any hook can subscribe. See useSettings. */
import { Appearance } from 'react-native'
import { setHapticsEnabled } from '@goose/ui-native'
import { DEFAULT_SETTINGS, type Settings } from '../../data/types'
import { schemeForLook } from '../../lib/look'

let current: Settings = DEFAULT_SETTINGS
const listeners = new Set<() => void>()

export function getSettingsSnapshot(): Settings {
  return current
}

export function subscribeSettings(cb: () => void): () => void {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

/** Replace the value (boot, or after a save) and tell every subscriber. */
export function publishSettings(next: Settings): void {
  current = next
  setHapticsEnabled(next.haptics)
  // forcing the colour scheme makes every useColorScheme() (and so every Screen) follow the Look; set here so the first frame is right
  Appearance.setColorScheme(schemeForLook(next.look))
  listeners.forEach((l) => l())
}
