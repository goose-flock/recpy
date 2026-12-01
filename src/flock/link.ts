// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { PantriLink } from './link.types'

/** Web and tests: Pantri cannot be reached. (Android: link.native.ts.) */
export const pantriLink: PantriLink = {
  installed: async () => false,
  send: async () => 'not_installed',
}

export const nibblLink: PantriLink = {
  installed: async () => false,
  send: async () => 'not_installed',
}
