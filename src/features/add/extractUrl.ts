// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Finding a web link in pasted text. Pure. */

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'`]+/gi
const NON_HTTP_RE = /\b(?:ftp|file|javascript|data|intent|content|market):\/\/?\S*/i

/** Trailing punctuation a sentence puts after a link, and a closing bracket that has no opening one inside the link. */
function trimTail(url: string): string {
  let u = url
  for (;;) {
    const last = u[u.length - 1]
    if (/[.,;:!?'"”’…]/.test(last)) u = u.slice(0, -1)
    else if (last === ')' && (u.match(/\(/g) ?? []).length < (u.match(/\)/g) ?? []).length) u = u.slice(0, -1)
    else if (last === ']' && (u.match(/\[/g) ?? []).length < (u.match(/\]/g) ?? []).length) u = u.slice(0, -1)
    else if (last === '}' || last === '>') u = u.slice(0, -1)
    else return u
  }
}

/** The first http(s) link in the text (a bare `www.` link gets https), with sentence punctuation removed; null when none. */
export function extractUrl(text: string): string | null {
  URL_RE.lastIndex = 0
  const m = URL_RE.exec(text)
  if (!m) return null
  const raw = trimTail(m[0])
  const candidate = /^www\./i.test(raw) ? `https://${raw}` : raw
  try {
    const u = new URL(candidate)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (!u.hostname.includes('.')) return null
    return candidate
  } catch {
    return null
  }
}

/** True when the text names a non-web link (ftp, file, javascript ...) and no web one. Add shows nothing for those. */
export function hasOnlyNonHttpLink(text: string): boolean {
  return extractUrl(text) === null && NON_HTTP_RE.test(text)
}

/** The text with its first link taken out. */
export function withoutUrl(text: string, url: string): string {
  const i = text.indexOf(url.replace(/^https:\/\/(?=www\.)/i, ''))
  if (i < 0) return text
  const bare = url.replace(/^https:\/\/(?=www\.)/i, '')
  return text.slice(0, i) + text.slice(i + bare.length)
}

/** The host of a link without `www.`, lower case; the link itself when it does not parse. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return url
  }
}
