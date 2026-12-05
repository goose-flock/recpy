// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Ingredient-line parser: "1 1/2 cups all-purpose flour, sifted" ->
 * { quantity: 1.5, unit: 'cup', item: 'all-purpose flour', prep: 'sifted', ... }.
 *
 * Pure, never throws. Anything it cannot read stays in `item` and lowers `confidence`,
 * so the recipe still shows the original line and the shopping list still gets a line.
 */
import { VULGAR, expandVulgar, NUMBER_WORDS, parseNumber } from '../lib/fractions'
import { MULTI_WORD_UNITS, lookupUnit, toBase, unitById } from '../lib/units'
import { decodeEntities, collapse } from '../lib/text'
import { normalizeItemKey } from '../lib/item'
import { findFood } from '../lib/foods'
import { cleanIngredientName } from '../lib/ingredientName'

export interface Measure {
  quantity: number
  unit: string
}

export interface ParsedIngredient {
  raw: string
  /** Null for "salt to taste" and unparseable lines. For a range this is the low end. */
  quantity: number | null
  /** High end of "2-3", else null. */
  quantityMax: number | null
  /** Canonical unit id (see lib/units.ts), null for plain counts ("3 eggs"). */
  unit: string | null
  /** Display name, quantity/unit/prep removed. */
  item: string
  /** Normalised key used to merge the same thing across recipes. */
  itemKey: string
  prep: string | null
  note: string | null
  optional: boolean
  /** "2 (14 oz) cans": the size of one container. */
  package: Measure | null
  /** An equivalent measure written beside the main one: "1 cup (240 ml)". */
  alt: Measure | null
  /** 0..1. Below 0.6 the UI should show the raw line. */
  confidence: number
}

const NUM_SRC = String.raw`(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\s+\d+\/\d+|\d+-\d+\/\d+|\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?|\.\d+)`
const WORD_NUM_SRC = `(?:${Object.keys(NUMBER_WORDS).filter((w) => !['few', 'couple'].includes(w)).join('|')})`
const RANGE_SEP = String.raw`\s*(?:-|–|—|to|or|–)\s*`

const NUM_RE = new RegExp(`^(${NUM_SRC})`)
const RANGE_RE = new RegExp(`^(${NUM_SRC})${RANGE_SEP}(${NUM_SRC})(?![\\d/])`, 'i')
const WORD_AND_HALF = new RegExp(`^(${WORD_NUM_SRC}) and a half\\b\\s*`, 'i')
const WORD_RANGE = new RegExp(`^(${WORD_NUM_SRC})${RANGE_SEP}(${WORD_NUM_SRC})\\b\\s*`, 'i')

const PRE_PREP_ADVERBS = String.raw`(?:finely|roughly|coarsely|thinly|thickly|freshly|lightly|very|well|loosely|firmly)`
const PREP_WORDS = [
  'chopped', 'diced', 'minced', 'sliced', 'grated', 'shredded', 'crushed', 'melted', 'softened', 'peeled', 'cubed',
  'mashed', 'beaten', 'sifted', 'drained', 'rinsed', 'trimmed', 'halved', 'quartered', 'julienned', 'crumbled', 'torn',
  'zested', 'juiced', 'deveined', 'pitted', 'cored', 'seeded', 'deseeded', 'thawed', 'squeezed', 'whisked', 'packed',
]
const LEADING_PREP_RE = new RegExp(
  String.raw`^((?:${PRE_PREP_ADVERBS}\s+)?(?:${PREP_WORDS.join('|')})(?:\s*(?:,|and|&)\s*(?:${PRE_PREP_ADVERBS}\s+)?(?:${PREP_WORDS.join('|')}))*)\s+(?!and\b|or\b)(.+)$`,
  'i',
)

const NOTE_TAIL_RE = /^(to taste|as needed|as required|to serve|for serving|for garnish(?:ing)?|for dusting|for greasing|for frying|for brushing|for the pan|for drizzling|plus more.*|or more.*|or to taste|divided|optional|if (?:desired|needed|you like).*|to garnish|to finish|for decoration|for topping|approximately.*|about.*)$/i

const PINCH_LIKE = new Set(['pinch', 'dash', 'handful', 'knob', 'drop', 'splash', 'drizzle', 'glug', 'sprinkle'])
const CONTAINER_LEAD_RE = /^(cans?|tins?|jars?|packs?|packets?|packages?|bags?|bottles?|cartons?)\b\s*(?:of\s+)?/i

const HEADING_RE = /^(?:for\s+(?:the\s+)?[\w '’&-]+|[A-Z][\w '’&/-]{1,40})\s*:\s*$/

/** "For the sauce:" or "Marinade:" style group headings. */
export function isIngredientHeading(line: string): boolean {
  const t = collapse(decodeEntities(line))
  if (!t || /\d/.test(t)) return false
  if (HEADING_RE.test(t)) return true
  return /^for\s+the\s+[\w '’&-]+$/i.test(t)
}

export function headingText(line: string): string {
  return collapse(decodeEntities(line)).replace(/:\s*$/, '').replace(/^for\s+(the\s+)?/i, '').trim()
}

function cleanLine(raw: string): string {
  let s = decodeEntities(raw).replace(/[   ]/g, ' ')
  s = s.replace(/^[\s\-•*▢☐◦·▪‣–—]+/, '').replace(/^\[\s*[xX ]?\s*\]\s*/, '')
  s = expandVulgar(s)
  // "1 - 1/2" is never a range, "1 1/2" is the mixed number
  s = s.replace(/(?<![\d/])(\d+)-(\d+\/\d+)/g, '$1 $2')
  // "2 -3 cloves" fine; tidy "1/2 tsp." style dots later
  const ADJ = '(?:boneless|skinless|bone-in|skin-on|large|medium|small|ripe|fresh|firm|lean|thick|thin|hard|soft|extra-lean|organic|free-range|dry|dried|raw)'
  s = s.replace(new RegExp(`\\b(${ADJ}),\\s+(?=${ADJ}\\b)`, 'gi'), '$1 ')
  return collapse(s)
}

function numberFromWord(w: string): number | null {
  const v = NUMBER_WORDS[w.toLowerCase()]
  return v === undefined ? null : v
}

interface Taken<T> {
  value: T
  rest: string
}

function takeQuantity(s: string): Taken<{ q: number; max: number | null }> | null {
  let m = WORD_AND_HALF.exec(s)
  if (m) {
    const base = numberFromWord(m[1])
    if (base !== null) return { value: { q: base + 0.5, max: null }, rest: s.slice(m[0].length) }
  }
  m = WORD_RANGE.exec(s)
  if (m) {
    const a = numberFromWord(m[1])
    const b = numberFromWord(m[2])
    if (a !== null && b !== null && b > a) return { value: { q: a, max: b }, rest: s.slice(m[0].length) }
  }
  m = RANGE_RE.exec(s)
  if (m) {
    const a = parseNumber(m[1])
    const b = parseNumber(m[2])
    // "1 2/3" must not be read as a range; the NUM alternation already prefers mixed numbers
    if (a !== null && b !== null && b > a) return { value: { q: a, max: b }, rest: s.slice(m[0].length).replace(/^\s+/, '') }
  }
  m = NUM_RE.exec(s)
  if (m) {
    const a = parseNumber(m[1])
    if (a !== null) return { value: { q: a, max: null }, rest: s.slice(m[0].length) }
  }
  const w = /^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|couple|few)\b(?:\s+of\b)?\s+/i.exec(s)
  if (w) {
    const word = w[1].toLowerCase()
    if (word === 'a' || word === 'an') {
      // "a" is a quantity only before something countable ("a pinch of", "a large onion")
      return { value: { q: 1, max: null }, rest: s.slice(w[0].length) }
    }
    if (word === 'couple') return { value: { q: 2, max: null }, rest: s.slice(w[0].length) }
    if (word === 'few') return { value: { q: 3, max: null }, rest: s.slice(w[0].length) }
    const v = numberFromWord(word)
    if (v !== null) {
      const rest = s.slice(w[0].length).replace(/^(?:an?\s+)/i, word === 'half' || word === 'quarter' ? '' : '$&')
      return { value: { q: v, max: null }, rest }
    }
  }
  return null
}

function takeUnit(s: string): Taken<string> | null {
  const low = s.toLowerCase()
  for (const mw of MULTI_WORD_UNITS) {
    if (low.startsWith(mw) && /^\W|^$/.test(low.slice(mw.length, mw.length + 1)) ) {
      const u = lookupUnit(mw)
      if (u) return { value: u.id, rest: s.slice(mw.length).replace(/^\.?\s*/, '') }
    }
  }
  const m = /^([A-Za-z#]+)\.?(?=$|[\s,;:)/(])/.exec(s)
  if (!m) return null
  const u = lookupUnit(m[1])
  if (!u) return null
  return { value: u.id, rest: s.slice(m[0].length).replace(/^\s+/, '') }
}

/** Parse "14 oz", "400g", "1 cup" fragments. */
function parseMeasure(text: string): Measure | null {
  const s = collapse(expandVulgar(text)).replace(/^about\s+|^approx\.?\s+|^approximately\s+|^around\s+/i, '')
  const q = takeQuantity(s)
  if (!q) return null
  const rest = q.rest.trim().replace(/^-\s*/, '')
  const u = takeUnit(rest)
  if (!u) return null
  if (q.value.max !== null) return null
  return { quantity: q.value.q, unit: u.value }
}

function splitTopLevelComma(s: string): [string, string | null] {
  let depth = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if ((c === ',' || c === ';') && depth === 0) return [s.slice(0, i), s.slice(i + 1)]
  }
  return [s, null]
}

function isPrepish(t: string): boolean {
  if (/^(?:\w+ly\s+)?[a-z]+ed(?:\s+(?:and|&)\s+[a-z]+ed)?$/i.test(t)) return true
  return new RegExp(`\\b(${PREP_WORDS.join('|')}|toasted|roasted|smoked|cut|into|diced|ground|cooked|trimmed|removed|stems?|skin|bone|room temperature|at room temp|cold|warm|rinse|washed|ripe|fresh)\\b`, 'i').test(t)
}

/** A note or prep phrase without stray brackets and empty comma slots ("), , minced" -> "minced"). */
function cleanNoteText(t: string): string {
  let s = t
  if ((s.match(/\(/g) ?? []).length !== (s.match(/\)/g) ?? []).length) s = s.replace(/[()]/g, ' ')
  return s.split(/\s*[,;]\s*/).map((p) => collapse(p)).filter((p) => /[\p{L}\p{N}]/u.test(p)).join(', ')
}

const emptyResult = (raw: string): ParsedIngredient => ({
  raw, quantity: null, quantityMax: null, unit: null, item: '', itemKey: '', prep: null, note: null, optional: false,
  package: null, alt: null, confidence: 0,
})

export function parseIngredientLine(rawInput: string): ParsedIngredient {
  const raw = rawInput
  let s = cleanLine(rawInput)
  const out = emptyResult(raw)
  if (!s) return out

  const notes: string[] = []
  let confidence = 1

  // --- "For serving: lemon wedges"
  const leadNote = /^(for (?:serving|garnish|topping|dusting|the pan|decoration)|to serve|garnish|topping|to garnish)\s*:\s*/i.exec(s)
  if (leadNote) {
    notes.push(leadNote[1].toLowerCase())
    s = s.slice(leadNote[0].length)
  }

  // --- optional markers
  const optRe = /\(\s*optional\s*\)|\boptional\b\s*[:,]?|\bif (?:desired|you like|using|needed)\b/i
  if (optRe.test(s)) {
    out.optional = true
    s = collapse(s.replace(/\(\s*optional\s*\)/gi, '').replace(/,?\s*\boptional\b\s*[:,]?/gi, ' ').replace(/,?\s*\bif (?:desired|you like|using)\b/gi, ''))
  }

  // --- juice/zest of N lemons
  const jz = /^(?:the\s+)?(juice|zest|rind|juice and zest|zest and juice)\s+of\s+(.+)$/i.exec(s)
  if (jz) {
    const inner = parseIngredientLine(jz[2])
    inner.raw = raw
    inner.prep = collapse(`${jz[1].toLowerCase()} only${inner.prep ? `, ${inner.prep}` : ''}`)
    inner.optional = inner.optional || out.optional
    if (inner.quantity === null) {
      inner.quantity = 1
      inner.unit = null
    }
    return inner
  }

  // --- quantity
  let rest = s
  const q = takeQuantity(rest)
  let hadQuantity = false
  let leadWordQuantity = false
  if (q) {
    // reject a lone "a"/"an"/"one" when it is followed by nothing we can treat as an item
    out.quantity = q.value.q
    out.quantityMax = q.value.max
    rest = q.rest.replace(/^\s+/, '')
    hadQuantity = true
    leadWordQuantity = /^(a|an|one|half|couple)\b/i.test(s)
  }

  // --- "2 x 400 g tins": multiplier then package size
  if (hadQuantity) {
    const mult = new RegExp(`^[x×]\\s*(${NUM_SRC})\\s*([A-Za-z.]+)\\s*`, 'i').exec(rest)
    if (mult) {
      const n = parseNumber(mult[1])
      const u = lookupUnit(mult[2])
      if (n !== null && u) {
        out.package = { quantity: n, unit: u.id }
        rest = rest.slice(mult[0].length)
      }
    }
  }

  // --- "a 14-ounce can", "2 14 oz cans"
  if (hadQuantity) {
    const sized = new RegExp(`^(${NUM_SRC})\\s*-?\\s*([A-Za-z]+)\\.?\\s+(?=(?:cans?|tins?|jars?|packages?|packs?|packets?|bottles?|bags?|cartons?|boxes)\\b)`, 'i').exec(rest)
    if (sized) {
      const n = parseNumber(sized[1])
      const u = lookupUnit(sized[2])
      if (n !== null && u && u.dim !== 'count') {
        out.package = { quantity: n, unit: u.id }
        rest = rest.slice(sized[0].length)
      }
    }
  }

  // --- parenthetical right after the quantity ("2 (14 oz) cans")
  let pre = /^\(([^)]*)\)\s*/.exec(rest)
  if (hadQuantity && pre) {
    const mz = parseMeasure(pre[1])
    if (mz) {
      out.package = mz
      rest = rest.slice(pre[0].length)
    }
  }

  // --- unit
  let unitTaken = false
  if (hadQuantity) {
    const u = takeUnit(rest)
    if (u) {
      out.unit = u.value
      rest = u.rest
      unitTaken = true
    }
  } else {
    const first = /^([A-Za-z]+)\b/.exec(rest)
    if (first && PINCH_LIKE.has(first[1].toLowerCase())) {
      const u = lookupUnit(first[1] === 'sprinkle' ? 'pinch' : first[1])
      if (u) {
        out.quantity = 1
        out.unit = u.id
        rest = rest.slice(first[0].length).replace(/^\s+/, '')
        unitTaken = true
        hadQuantity = true
      }
    }
  }
  // dozen: normalise to 12 pieces
  if (out.unit === 'dozen' && out.quantity !== null) {
    out.quantity *= 12
    if (out.quantityMax !== null) out.quantityMax *= 12
    out.unit = null
  }
  if (out.unit === 'piece') out.unit = null

  // --- parenthetical or "/ alt" right after the unit
  const post = /^\(([^)]*)\)\s*/.exec(rest)
  if (unitTaken && post) {
    const mz = parseMeasure(post[1])
    if (mz) {
      const u = unitById(out.unit)
      if (u?.container) {
        if (!out.package) out.package = mz
      } else if (!out.alt) {
        out.alt = mz
      }
      rest = rest.slice(post[0].length)
    }
  }
  const slash = new RegExp(`^(?:/|or)\\s*(${NUM_SRC}\\s*[A-Za-z.]+(?:\\s*oz)?)\\s*`, 'i').exec(rest)
  if (unitTaken && slash) {
    const mz = parseMeasure(slash[1])
    if (mz) {
      if (!out.alt) out.alt = mz
      rest = rest.slice(slash[0].length)
    }
  }

  // "1 cup plus 2 tablespoons flour"
  const plus = new RegExp(`^(?:plus|\\+)\\s+(${NUM_SRC}\\s*[A-Za-z.]+)\\s*(?:of\\s+)?`, 'i').exec(rest)
  if (plus) {
    notes.push(`plus ${plus[1]}`)
    confidence -= 0.1
    rest = rest.slice(plus[0].length)
  }

  rest = rest.replace(/^(of|-|:|–)\s+/i, '').replace(/^of\s+/i, '')

  // a bare "can of X" after a mass/volume unit
  if (out.unit && unitById(out.unit)?.dim !== 'count') rest = rest.replace(CONTAINER_LEAD_RE, '')

  // --- trailing parentheses and dashes become notes
  let item = rest
  const trailParens: string[] = []
  item = item.replace(/\s*\(([^)]*)\)\s*/g, (_, inner: string) => {
    trailParens.push(inner.trim())
    return ' '
  })
  item = collapse(item)
  for (const p of trailParens) {
    if (!p) continue
    const mz = parseMeasure(p)
    if (mz && !out.alt && !out.package && /^(about|approx|around)?\s*\d/i.test(p)) {
      // "1 onion (about 150 g)" -> keep as an alternative measure
      out.alt = mz
    } else notes.push(p)
  }

  // --- comma tail
  let [head, tail] = splitTopLevelComma(item)
  head = collapse(head)
  let prep: string | null = null
  if (tail !== null) {
    const t = collapse(tail)
    if (t) {
      if (/^or\b/i.test(t)) notes.push(t)
      else if (NOTE_TAIL_RE.test(t)) notes.push(t)
      else if (isPrepish(t)) prep = t
      else notes.push(t)
    }
  }
  // "... - note" tails
  const dash = /\s[-–—]\s(.+)$/.exec(head)
  if (dash && !/\d\s*[-–]\s*\d/.test(head)) {
    notes.push(dash[1])
    head = head.slice(0, dash.index)
  }
  // inline tails "to taste", "for garnish"
  const inline = /\s+(to taste|for garnish(?:ing)?|for serving|to serve|for dusting|for frying|as needed|for greasing)$/i.exec(head)
  if (inline) {
    notes.push(inline[1])
    head = collapse(head.slice(0, inline.index))
  }
  // leading prep words: "finely chopped onion"
  let lead = LEADING_PREP_RE.exec(head)
  while (lead) {
    prep = prep ? `${lead[1]}, ${prep}` : lead[1]
    head = collapse(lead[2])
    lead = LEADING_PREP_RE.exec(head)
  }
  // "cut into" tails glued to the head: "chicken breast cut into cubes"
  const cut = /^(.+?)\s+((?:cut|chopped|sliced|diced|torn|broken|crushed|grated|peeled|cubed)\s+(?:into|in|to)\b.*)$/i.exec(head)
  if (cut) {
    head = collapse(cut[1])
    prep = prep ? `${prep}, ${cut[2]}` : cut[2]
  }
  head = head.replace(/^(?:of|the)\s+/i, '').replace(/[.:]+$/, '').trim()

  // stray brackets and commas, size words and trailing prep words ("red chilli deseeded and finely chopped") leave the name
  const tidy = cleanIngredientName(head, { keepSize: true })
  if (tidy.name) {
    head = tidy.name
    if (tidy.prep) prep = prep ? `${tidy.prep}, ${prep}` : tidy.prep
    // "medium cloves garlic": the count word is the unit
    if (tidy.unit && !unitTaken && out.quantity !== null) {
      out.unit = tidy.unit
      unitTaken = true
    }
  }
  prep = prep ? cleanNoteText(prep) || null : null
  for (let i = notes.length - 1; i >= 0; i--) {
    notes[i] = cleanNoteText(notes[i])
    if (!notes[i]) notes.splice(i, 1)
  }

  // "3 garlic cloves", "2 celery sticks", "4 salmon fillets": the unit trails the name
  if (!unitTaken && out.quantity !== null) {
    const trail = /^(.+?)\s+(cloves?|sticks?|stalks?|sprigs?|slices?|fillets?|heads?|bulbs?|bunch(?:es)?|sheets?|rashers?)$/i.exec(head)
    if (trail && trail[1].split(' ').length <= 3 && !/^(of|and|or)$/i.test(trail[1])) {
      const u = lookupUnit(trail[2])
      if (u) {
        out.unit = u.id
        head = collapse(trail[1])
        unitTaken = true
      }
    }
  }

  // "a large onion" etc: the quantity was the article
  if (out.quantity === 1 && leadWordQuantity && !unitTaken && !head) out.quantity = null

  // "2 cloves" (the spice): nothing is left after the count word, so the word is the item
  if (!head && out.quantity !== null && out.unit && ['clove', 'stick', 'stalk', 'sprig', 'slice', 'fillet', 'head', 'bulb', 'bunch', 'sheet', 'rasher', 'ball'].includes(out.unit)) {
    head = out.unit
    out.unit = null
  }

  out.item = head
  out.prep = prep
  out.note = notes.length ? notes.join('; ') : null
  out.itemKey = normalizeItemKey(head)
  // tomatoes in a can are not tomatoes in the produce aisle
  if (out.unit === 'can' && !out.itemKey.startsWith('canned ') && findFood(out.itemKey)?.aisle === 'Produce') out.itemKey = `canned ${out.itemKey}`

  // --- confidence
  if (!head) confidence = 0
  else {
    if (out.quantity === null && !/(to taste|as needed|for )/i.test(out.note ?? '') && !inline) confidence -= 0.2
    if (/\d/.test(head)) confidence -= 0.2
    if (head.length > 60) confidence -= 0.2
    if (out.unit && !unitById(out.unit)) confidence -= 0.3
  }
  out.confidence = Math.max(0, Math.min(1, Math.round(confidence * 100) / 100))
  return out
}

/** "salt and pepper" is two shopping items. */
export function parseIngredientLines(raw: string): ParsedIngredient[] {
  const p = parseIngredientLine(raw)
  const m = /^((?:sea |kosher |table |fine |flaky )?salt)\s*(?:and|&|\+|\/)\s*((?:freshly ground |ground )?(?:black |white )?pepper)$/i.exec(p.item)
  if (m) {
    return [
      { ...p, item: m[1], itemKey: normalizeItemKey(m[1]) },
      { ...p, item: m[2], itemKey: normalizeItemKey(m[2]) },
    ]
  }
  return [p]
}

export interface IngredientGroup {
  heading: string | null
  lines: ParsedIngredient[]
}

/** Parse a block of lines with optional group headings ("For the sauce:"). */
export function parseIngredientBlock(lines: string[]): IngredientGroup[] {
  const groups: IngredientGroup[] = []
  let cur: IngredientGroup = { heading: null, lines: [] }
  for (const l of lines) {
    if (!l || !collapse(l)) continue
    if (isIngredientHeading(l)) {
      if (cur.lines.length || cur.heading) groups.push(cur)
      cur = { heading: headingText(l), lines: [] }
      continue
    }
    cur.lines.push(...parseIngredientLines(l))
  }
  if (cur.lines.length || cur.heading) groups.push(cur)
  return groups
}

/** Total amount of a parsed ingredient in base units (g / ml / count), range collapsed to its high end. */
export function baseAmount(p: ParsedIngredient): { dim: string; value: number } | null {
  if (p.quantity === null) return null
  return toBase(p.quantityMax ?? p.quantity, p.unit)
}

export { VULGAR }
