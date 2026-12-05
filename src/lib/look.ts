// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Look setting: Black (the default), Paper, or Like phone. It is stored locally under the key `flock.look`
 * (see `SETTING_IDS` in the profile repository). Pure.
 */
export type Look = 'black' | 'paper' | 'phone'

export const DEFAULT_LOOK: Look = 'black'

export const LOOKS: ReadonlyArray<{ value: Look; label: string }> = [
  { value: 'black', label: 'Black' },
  { value: 'paper', label: 'Paper' },
  { value: 'phone', label: 'Like phone' },
]

/** The colour scheme to force on the app: Black is dark, Paper is light, Like phone follows the phone. */
export function schemeForLook(look: Look): 'dark' | 'light' | 'unspecified' {
  return look === 'paper' ? 'light' : look === 'phone' ? 'unspecified' : 'dark'
}

/** A stored value that is not one of the three looks (a stale or hand-edited row) counts as Black. */
export function asLook(v: unknown): Look {
  return v === 'paper' || v === 'phone' || v === 'black' ? v : DEFAULT_LOOK
}
