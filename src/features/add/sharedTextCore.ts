// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The pure half of a share into Recpy (no native module, so it loads in tests and on web): what a shared
 * { text, subject } becomes. `sharedText.ts` (Android) wraps it over the `recpy-share-in` module.
 */
import { classifyPaste } from './classify'

export type SharedItem = { url: string } | { text: string }

/** A browser shares "title + link" (subject and text); an app shares a caption as text. A link wins whatever surrounds it. */
export function sharedToItem(s: { text: string; subject?: string | null }): SharedItem | null {
  const text = s.text.trim() || (s.subject ?? '').trim()
  if (!text) return null
  const c = classifyPaste(text)
  if (c.kind === 'link') return { url: c.url }
  return { text }
}
