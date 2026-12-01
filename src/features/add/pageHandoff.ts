// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * "Open the page" hands the page it read back to Add. Memory only, taken once: Add reads it when it
 * comes into focus again.
 */
export interface PageHandoff {
  url: string
  html: string
  finalUrl: string
}

let held: PageHandoff | null = null

export const pageHandoff = {
  set(h: PageHandoff): void {
    held = h
  },
  take(): PageHandoff | null {
    const h = held
    held = null
    return h
  },
}
