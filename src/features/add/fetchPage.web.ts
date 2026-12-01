// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Web: no link import (CORS). Add says "Link import works in the Android app. Paste the recipe text here." */
import type { PageFetcher } from './pageTypes'

export type { FetchError, PageFetcher, PageResult } from './pageTypes'

export const pageFetcher: PageFetcher = {
  fetch: async () => ({ error: 'web' }),
}
