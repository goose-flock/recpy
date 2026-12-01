// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { flockLink } from '@goose/flock-link'
import { FLOCK_PACKAGES } from '@goose/flock-events'
import type { PantriLink } from './link.types'

/** `@goose/flock-link`: `flockLink` is null in a build without the module (then Pantri counts as not installed). */
const link = flockLink

export const pantriLink: PantriLink = {
  async installed() {
    try {
      return link ? link.isInstalled(FLOCK_PACKAGES.pantri) : false
    } catch {
      return false
    }
  },
  async send(json) {
    if (!link) return 'not_installed'
    try {
      return await link.send(FLOCK_PACKAGES.pantri, json)
    } catch {
      return 'rejected'
    }
  },
}
