// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { flockLink } from '@goose/flock-link'
import { FLOCK_PACKAGES } from '@goose/flock-events'
import type { PantriLink } from './link.types'

/** `@goose/flock-link`: `flockLink` is null in a build without the module (then Pantri counts as not installed). */
const link = flockLink

function linkTo(pkg: string): PantriLink {
  return {
    async installed() {
      try {
        return link ? link.isInstalled(pkg) : false
      } catch {
        return false
      }
    },
    async send(json) {
      if (!link) return 'not_installed'
      try {
        return await link.send(pkg, json)
      } catch {
        return 'rejected'
      }
    },
  }
}

export const pantriLink: PantriLink = linkTo(FLOCK_PACKAGES.pantri)
/** Nibbl takes `recpy.meal_cooked` (the same link kit, another receiver). */
export const nibblLink: PantriLink = linkTo(FLOCK_PACKAGES.nibbl)
