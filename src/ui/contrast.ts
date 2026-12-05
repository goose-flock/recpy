// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The kit's muted ink on paper is 3.2:1 (46% black on #f6f5f2). Recpy darkens it to 58%, 4.8:1 on paper and 4.6:1 on
 * the raised grey, until the token itself changes. Imported once at the root, before any screen draws. Dark is untouched.
 */
import { palettes } from '@goose/tokens'

palettes.light.ink3 = 'rgba(8,8,8,0.58)'
