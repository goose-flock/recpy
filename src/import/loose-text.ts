// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Headingless text and captions: "crispy gnocchi, burrata ... / 500g gnocchi, 250g cherry tomatoes ... / pan fry the
 * gnocchi ...". `importRecipeFromText` handles text that has Ingredients and Method headings; this
 * reads what a person writes under a video. Pure, never throws.
 *
 * What it does, in order:
 *  1. Drops emoji, hashtags, @mentions, URLs, "link in bio" style lines and bullets.
 *  2. Sorts each remaining line: a meta line (serves, times), a numbered or imperative line (step), a comma list with
 *     two or more quantity-led parts (ingredients), a quantity-led line (ingredient), a known food of at most four
 *     words (ingredient), a long line (step), or the title (the first remaining line of at most 60 characters).
 *  3. Splits a step line at ", " or ". " where the next part starts with a cooking verb.
 * Returns null with fewer than 2 ingredients or no step: Add then says it could not find a recipe.
 */
import { findFood } from '../lib/foods'
import { normalizeItemKey } from '../lib/item'
import { collapse } from '../lib/text'
import { parseIngredientLine } from './ingredient-line'
import { parseDurationText, parseYield } from './schema-recipe'
import { detectTimers } from './steps'
import { emptyRecipe, type ImportedRecipe } from './types'

export const COOKING_VERBS = [
  'add', 'bake', 'beat', 'blend', 'boil', 'bring', 'chop', 'combine', 'cook', 'cover', 'drain', 'fold', 'fry', 'pan fry', 'grate',
  'grill', 'heat', 'knead', 'marinate', 'melt', 'mix', 'place', 'pour', 'preheat', 'put', 'reduce', 'remove', 'roast', 'sauté',
  'saute', 'season', 'serve', 'simmer', 'slice', 'spread', 'sprinkle', 'stir', 'tear', 'toss', 'transfer', 'whisk',
] as const

const VERB_RE = new RegExp(`^(?:${[...COOKING_VERBS].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}])`, 'iu')

const EMOJI_RE = /[\p{Extended_Pictographic}‍️⃣\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}]/gu
const HASHTAG_RE = /(^|\s)#[\p{L}\p{N}_]+/gu
const MENTION_RE = /(^|\s)@[\w.]+/g
const URL_RE = /https?:\/\/\S+|www\.\S+/gi
const FLUFF_LINE_RE = /\blink in (?:my )?bio\b|\bfollow (?:me|us|for)\b|\bsave (?:this|it) for later\b|\bcomment\b.*\b(?:recipe|below)\b|\bfull recipe (?:on|in|at)\b|\bdm (?:me|us)\b|\btag (?:a|your) friend\b|\bsubscribe\b/i
const BULLET_RE = /^[\s\-•*·▪▫◦–—>]+/
const NUMBERED_RE = /^(?:step\s*)?(\d{1,2})\s*[.):]\s+(\S.*)$/i
const ING_HEAD_RE = /^(?:ingredients?|what you(?:'|’)ll need|you(?:'|’)ll need|you need)\s*(?::|$)\s*(.*)$/i
const METHOD_HEAD_RE = /^(?:method|directions?|instructions?|steps?|preparation|how to(?: make it)?)\s*(?::|$)\s*(.*)$/i
const META_RE = /^(serves?|servings?|makes|yields?|prep(?:aration)?\s*time|cook(?:ing)?\s*time|total\s*time|time)\b\s*:?\s*(.*)$/i
const QUANTITY_LED_RE = /^(?:\d|[½¼¾⅓⅔⅛⅜⅝⅞]|(?:a|one|two|three|half)\s+(?:pinch|dash|handful|splash|knob|drizzle|glug)\b)/i
const NOT_A_QUANTITY_RE = /^[\d.,/½¼¾⅓⅔⅛\s-]+(?:more\s+)?(?:min(?:ute)?s?|hours?|hrs?|sec(?:ond)?s?|degrees?|°|f\b|c\b|x\b)/i
const PREP_TAIL_RE = /^(?:(?:finely|roughly|thinly|freshly|lightly)\s+)?\w+ed\b|^(?:to taste|optional|for\b|plus\b|or\b)/i

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length
const sentenceCase = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)
const upperFirst = sentenceCase

function clean(text: string): string[] {
  const t = text
    .replace(/\r/g, '')
    .replace(/(\d)️?⃣/gu, '$1. ')
    .replace(EMOJI_RE, ' ')
    .replace(URL_RE, ' ')
    .replace(HASHTAG_RE, ' ')
    .replace(MENTION_RE, ' ')
    // a header in the middle of a line ("Dan dan noodles 🍜 You need: ...") starts its own line
    .replace(/[ \t]+((?:ingredients?|what you(?:'|’)ll need|you(?:'|’)ll need|you need|method|directions?|instructions?)\s*:)/gi, '\n$1')
  const out: string[] = []
  for (const raw of t.split('\n')) {
    const line = collapse(raw.replace(BULLET_RE, ''))
    if (!line || !/[\p{L}\p{N}]/u.test(line) || FLUFF_LINE_RE.test(line)) continue
    out.push(line)
  }
  return out
}

/** A part is quantity-led when it starts with an amount that is not a time or a temperature. */
const isQuantityLed = (p: string): boolean => QUANTITY_LED_RE.test(p) && !NOT_A_QUANTITY_RE.test(p)

function isKnownFood(line: string): boolean {
  if (words(line) > 4) return false
  const key = normalizeItemKey(line)
  return key !== '' && !!findFood(key)
}

/** Split a comma list into parts, gluing prep tails ("2 eggs, beaten") back onto the part before them. */
function commaParts(line: string): string[] {
  const out: string[] = []
  for (const part of line.split(/,\s*|;\s*/).map((p) => p.trim().replace(/[.]+$/, '')).filter(Boolean)) {
    if (out.length && !isQuantityLed(part) && PREP_TAIL_RE.test(part) && words(part) <= 3) out[out.length - 1] += `, ${part}`
    else out.push(part.replace(/^(?:and|&)\s+/i, ''))
  }
  return out
}

/** Split a step line where the next part starts with a cooking verb ("..., add tomatoes", "... . Tear burrata"). */
function splitSteps(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let depth = 0
  let last = 0
  const push = (piece: string, delim: string) => {
    const p = piece.trim()
    if (!p) return
    if (cur && VERB_RE.test(p)) {
      out.push(cur)
      cur = p
    } else cur = cur ? `${cur}${delim === '.' ? '. ' : ', '}${p}` : p
  }
  let prevDelim = ','
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (depth === 0 && (c === ',' || c === '.') && /\s/.test(line[i + 1] ?? '') && !(c === '.' && /\d$/.test(line.slice(Math.max(0, i - 1), i)) && /^\s*\d/.test(line.slice(i + 1)))) {
      push(line.slice(last, i), prevDelim)
      prevDelim = c
      last = i + 1
    }
  }
  push(line.slice(last), prevDelim)
  if (cur) out.push(cur)
  return out.map((s) => upperFirst(s.replace(/[,;]\s*$/, '').trim())).filter(Boolean)
}

function titleFromFirstLine(line: string): string {
  const parts = line.split(',').map((p) => collapse(p))
  const listy = parts.length >= 3 && parts.every((p) => p && words(p) <= 4 && !/^\d/.test(p) && !/^(?:and|&)\b/i.test(p) && !VERB_RE.test(p))
  const t = listy ? `${sentenceCase(parts[0])} with ${parts[1].toLowerCase()}` : line
  return upperFirst(t.replace(/[\s:;,.!-]+$/, ''))
}

export function importLooseText(text: string): ImportedRecipe | null {
  const first = readLines(clean(text), text)
  if (first) return first
  // One long paragraph with no line breaks: read it sentence by sentence.
  const flat = clean(text)
  if (flat.length <= 2 && flat.some((l) => l.length > 120)) {
    const sentences = flat.flatMap((l) => l.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u))
    if (sentences.length > flat.length) return readLines(sentences, text)
  }
  return null
}

function readLines(lines: string[], text: string): ImportedRecipe | null {
  if (lines.length === 0) return null
  const r = emptyRecipe('text')
  let title: string | null = null
  let seenContent = false
  let mode: 'auto' | 'ingredients' | 'steps' = 'auto'
  const ingredientLines: string[] = []
  const stepTexts: string[] = []
  // Lines no rule claimed, with how many ingredients came before each; used when a list is followed by plain steps.
  const unplaced: { line: string; after: number }[] = []
  let servingsSet = false

  const addIngredientParts = (line: string, all: boolean) => {
    for (const p of commaParts(line)) if (!all || words(p) <= 6) ingredientLines.push(p)
  }

  const queue = [...lines]
  while (queue.length) {
    let line = queue.shift() as string
    // section headers, with whatever follows on the same line
    const ih = ING_HEAD_RE.exec(line)
    if (ih) {
      seenContent = true
      if (ih[1]) {
        // "Ingredients: a, b, c. Melt the butter ...": the first sentence is the list, the rest is read as lines
        const [list, ...rest] = ih[1].split(/(?<=[.!?])\s+(?=[\p{Lu}])/u)
        addIngredientParts(list, true)
        queue.unshift(...rest)
        mode = 'auto'
      } else mode = 'ingredients'
      continue
    }
    const mh = METHOD_HEAD_RE.exec(line)
    if (mh) {
      mode = 'steps'
      seenContent = true
      if (mh[1]) stepTexts.push(...splitSteps(mh[1]))
      continue
    }
    // yield and times
    const meta = META_RE.exec(line)
    if (meta && words(line) <= 6) {
      const key = meta[1].toLowerCase()
      if (/^(serves?|servings?|makes|yields?)$/.test(key)) {
        const y = parseYield(meta[2])
        if (y.servings) {
          r.servings = y.servings
          r.servingsMax = y.servingsMax
          r.yieldLabel = y.label
          servingsSet = true
        }
      } else if (/total/.test(key) || key === 'time') r.totalSec = parseDurationText(meta[2])
      else if (/prep/.test(key)) r.prepSec = parseDurationText(meta[2])
      else r.cookSec = parseDurationText(meta[2])
      seenContent = true
      continue
    }
    line = line.replace(/\s+/g, ' ')
    // a short first line followed by "Serves 4" is the title, even when it opens with a cooking word ("Mix and match")
    if (!seenContent && title === null && line.length <= 60 && queue.length && META_RE.test(queue[0]) && !isQuantityLed(line) && !NUMBERED_RE.test(line)) {
      title = titleFromFirstLine(line)
      seenContent = true
      continue
    }
    const numbered = NUMBERED_RE.exec(line)
    if (numbered) {
      stepTexts.push(upperFirst(numbered[2].trim()))
      seenContent = true
      continue
    }
    if (mode === 'steps') {
      stepTexts.push(...splitSteps(line))
      continue
    }
    if (mode === 'ingredients' && !VERB_RE.test(line) && line.length <= 60) {
      addIngredientParts(line, true)
      continue
    }
    const parts = line.includes(',') || line.includes(';') ? commaParts(line) : [line]
    const qParts = parts.filter(isQuantityLed).length
    if (qParts >= 2) {
      let list = parts
      // "Lemon pasta 200 g spaghetti, 1 lemon, ...": the words before the first amount are the title
      if (title === null && !seenContent && !isQuantityLed(parts[0])) {
        const lead = /^(\D+?)\s+(\d.*)$/.exec(parts[0])
        if (lead && words(lead[1]) <= 6) {
          title = titleFromFirstLine(lead[1])
          list = [lead[2], ...parts.slice(1)]
        }
      }
      // a list of amounts: every short part is an ingredient, even a bare "basil"
      for (const p of list) if (words(p) <= 6 || isQuantityLed(p)) ingredientLines.push(p)
      seenContent = true
      continue
    }
    if (VERB_RE.test(line)) {
      stepTexts.push(...splitSteps(line))
      seenContent = true
      continue
    }
    if (isQuantityLed(line) && words(line) <= 8) {
      ingredientLines.push(line.replace(/[.]+$/, ''))
      seenContent = true
      continue
    }
    if (!seenContent && title === null && line.length <= 60) {
      title = titleFromFirstLine(line)
      seenContent = true
      continue
    }
    if (isKnownFood(line)) {
      ingredientLines.push(line.replace(/[.]+$/, ''))
      continue
    }
    if (stepTexts.length > 0 && words(line) >= 4) {
      // a sentence after the method has started carries on the method, even when it opens with a verb we do not list
      stepTexts.push(...splitSteps(line))
      continue
    }
    if (line.length > 60) {
      stepTexts.push(...splitSteps(line))
      seenContent = true
      continue
    }
    if (title === null && ingredientLines.length === 0 && stepTexts.length === 0 && line.length <= 60) title = titleFromFirstLine(line)
    // anything else is chatter ("so easy!"); kept aside in case it turns out to be the method
    unplaced.push({ line, after: ingredientLines.length })
  }

  // Ingredients with no step found: plain sentences right after the last ingredient are the method ("Eat it.").
  if (stepTexts.length === 0 && ingredientLines.length >= 2) {
    for (const u of unplaced) {
      if (u.after === ingredientLines.length && words(u.line) >= 2 && !/[!?]$/.test(u.line) && !isQuantityLed(u.line)) stepTexts.push(...splitSteps(u.line))
    }
  }

  for (const l of ingredientLines) r.ingredients.push({ group: null, parsed: parseIngredientLine(l) })
  r.steps = stepTexts.map((t) => ({ section: null, text: t, timers: detectTimers(t) }))
  if (r.ingredients.length < 2 || r.steps.length === 0) return null

  r.title = title ?? 'Pasted recipe'
  if (title === null) r.warnings.push('no title found, called it "Pasted recipe"')
  if (!servingsSet) {
    r.servings = 2
    r.warnings.push('no servings in the text, set to 2')
  }
  if (/(?:\.{3}|…)\s*(?:more)?\s*$/i.test(text.trim())) r.warnings.push('the text looks cut short')
  return r
}
