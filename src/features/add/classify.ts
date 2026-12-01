// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** What was pasted into Add: a link, a recipe with headings, a caption, or nothing. Pure. */
import { extractUrl, hostOf, withoutUrl } from './extractUrl'

export type SocialHost = 'instagram' | 'tiktok' | 'facebook' | 'youtube' | 'threads'

export type Classified =
  | { kind: 'empty' }
  | { kind: 'link'; url: string }
  | { kind: 'recipe' | 'caption'; text: string; url?: string }

const ING_HEAD = /^\s*(?:ingredients?|what you(?:'|’)ll need|you will need)\s*:?\s*$/im
const DIR_HEAD = /^\s*(?:directions?|instructions?|method|steps?|preparation|how to make it)\s*:?\s*$/im

/** How short a line around a link may be and still count as "a title and a link", not a caption. */
const SHORT_LINE = 80

/** A single link, or a link with at most two short lines around it (a share's title, "Check this out"), is a link. */
export function classifyPaste(text: string): Classified {
  const t = text.trim()
  if (!t) return { kind: 'empty' }
  const url = extractUrl(t)
  if (url) {
    const rest = withoutUrl(t, url).split('\n').map((l) => l.trim()).filter(Boolean)
    if (rest.length <= 2 && rest.every((l) => l.length <= SHORT_LINE)) return { kind: 'link', url }
  }
  const headed = ING_HEAD.test(t) && DIR_HEAD.test(t)
  const kind = headed ? 'recipe' : 'caption'
  return url ? { kind, text: t, url } : { kind, text: t }
}

/** Which social network a link belongs to, when Recpy has special handling for it. */
export function socialHost(url: string): SocialHost | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const h = u.hostname.toLowerCase()
  const is = (d: string) => h === d || h.endsWith(`.${d}`)
  if (is('instagram.com') || h === 'instagr.am') return 'instagram'
  if (is('tiktok.com')) return 'tiktok'
  if (is('facebook.com') || h === 'fb.watch' || h === 'fb.me') return 'facebook'
  if (is('youtube.com') && /^\/shorts(\/|$)/i.test(u.pathname)) return 'youtube'
  if (is('threads.net') || is('threads.com')) return 'threads'
  return null
}

const NAMES: Record<SocialHost, string> = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube', threads: 'Threads' }
export const socialName = (s: SocialHost): string => NAMES[s]

export { hostOf }
