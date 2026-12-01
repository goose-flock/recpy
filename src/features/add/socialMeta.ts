// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** A social post page carries its caption in `og:description` (or `meta[name=description]`). Pure. */
import { parseHtml, findAll } from '../../import/html'

/** The page's description meta text, or null. Prefers og:description. */
export function metaDescription(html: string): string | null {
  let root
  try {
    root = parseHtml(html)
  } catch {
    return null
  }
  const metas = findAll(root, (n) => n.type === 'element' && n.tag === 'meta')
  const content = (pred: (a: Record<string, string>) => boolean): string | null => {
    for (const m of metas) if (pred(m.attrs) && m.attrs.content?.trim()) return m.attrs.content.trim()
    return null
  }
  return (
    content((a) => (a.property ?? '').toLowerCase() === 'og:description') ??
    content((a) => (a.name ?? '').toLowerCase() === 'og:description') ??
    content((a) => (a.name ?? '').toLowerCase() === 'description') ??
    content((a) => (a.name ?? '').toLowerCase() === 'twitter:description')
  )
}

/** The page's og:image, for the preview thumbnail. */
export function metaImage(html: string): string | null {
  try {
    const metas = findAll(parseHtml(html), (n) => n.type === 'element' && n.tag === 'meta')
    for (const m of metas) if ((m.attrs.property ?? m.attrs.name ?? '').toLowerCase() === 'og:image' && /^https?:\/\//i.test(m.attrs.content ?? '')) return m.attrs.content
  } catch {
    // no picture
  }
  return null
}
