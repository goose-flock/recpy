// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Time for screens and models. `today` is the local calendar day, never epoch ms; `now` is epoch ms. */

/** Local `YYYY-MM-DD`. */
export function today(at: number = Date.now()): string {
  const d = new Date(at)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function now(): number {
  return Date.now()
}
