// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { DEFAULT_LOOK, LOOK_KEY, parseLook, resolveLook, type Look } from '@goose/tokens'

/**
 * The Look setting: Black (the default), Paper, or Like phone. It is stored locally under the key `flock.look`
 * (see `SETTING_IDS` in the profile repository). The type, the key and the parser are the kit's, shared by every Flock app. Pure.
 */
export { DEFAULT_LOOK, LOOK_KEY, parseLook }
export type { Look }

export const LOOKS: ReadonlyArray<{ value: Look; label: string }> = [
  { value: 'black', label: 'Black' },
  { value: 'paper', label: 'Paper' },
  { value: 'phone', label: 'Like phone' },
]

/** The colour scheme to force on the app: Black is dark, Paper is light, Like phone follows the phone. */
export function schemeForLook(look: Look): 'dark' | 'light' | 'unspecified' {
  return look === 'phone' ? 'unspecified' : resolveLook(look, null)
}
