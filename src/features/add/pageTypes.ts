// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Types of the page-fetching seam. Kept apart from fetchPage.ts so the web stub can share them. */

export type FetchError =
  | 'web' // no implementation on web
  | 'blocked' // 401, 403, 429, or a challenge page
  | 'http' // 404, 500 and the like
  | 'not-html'
  | 'too-large'
  | 'timeout'
  | 'offline'

export type PageResult = { html: string; finalUrl: string } | { error: FetchError; status?: number }

export interface PageFetcher {
  fetch(url: string, opts?: { signal?: AbortSignal }): Promise<PageResult>
}
