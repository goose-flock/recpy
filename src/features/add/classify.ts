// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** What was pasted into Add: a link, a recipe with headings, a caption, or nothing. Pure. */
import { parseIngredientLine } from '../../import/ingredient-line'
import { importLooseText } from '../../import/loose-text'
import { extractUrl, hostOf, withoutUrl } from './extractUrl'

export type SocialHost = 'instagram' | 'tiktok' | 'facebook' | 'youtube' | 'threads'

export type Classified =
  | { kind: 'empty' }
  | { kind: 'link'; url: string }
  | { kind: 'recipe' | 'caption'; text: string; url?: string }

const ING_HEAD = /^\s*(?:ingredients?|what you(?:'|’)ll need|you will need)\s*:?\s*$/im
const DIR_HEAD = /^\s*(?:directions?|instructions?|method|steps?|preparation|how to make it)\s*:?\s*$/im

/** A post's own marks (hashtags, @mentions, emoji, "link in bio"): text that has them was written for a feed, not as a recipe. */
const SOCIAL_MARKS = /(?:^|\s)[#@][\p{L}\p{N}_.]+|\p{Extended_Pictographic}|\blink in (?:my )?bio\b|\bfollow (?:me|us)\b/u

/** Longest a line may be and still be one ingredient on its own line. */
const INGREDIENT_LINE_WORDS = 8

/**
 * Text with no headings that is still a recipe: at least two lines that each read as an ingredient (an amount, a
 * unit and a food, or a count and a food, by the ingredient-line parser) and a method the loose reader finds. Prose and posts stay captions.
 */
export function looksLikeRecipe(text: string): boolean {
  if (SOCIAL_MARKS.test(text)) return false
  const ingredientLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l.split(/\s+/).length <= INGREDIENT_LINE_WORDS && !/^(?:step\s*)?\d{1,2}\s*[.):]\s/i.test(l))
    .filter((l) => {
      const p = parseIngredientLine(l)
      return p.quantity !== null && p.item !== '' && p.confidence >= 0.6
    })
  if (ingredientLines.length < 2) return false
  const found = importLooseText(text)
  return !!found && found.ingredients.length >= 2 && found.steps.length >= 1
}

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
  const kind = (ING_HEAD.test(t) && DIR_HEAD.test(t)) || looksLikeRecipe(t) ? 'recipe' : 'caption'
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
