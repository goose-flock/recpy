// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Instruction text: splitting into steps and finding the timers a cook would want. */
import { htmlToText, collapse } from '../lib/text'
import { expandVulgar, parseNumber } from '../lib/fractions'
import type { StepTimer } from './types'

/** Split an instruction blob into steps: by line, by "1." numbering, else (if very long) by sentence. */
export function splitInstructionText(raw: string): string[] {
  const text = htmlToText(raw)
  if (!text) return []
  let parts = text.split(/\n+/).map(collapse).filter(Boolean)
  if (parts.length === 1) {
    // "1. Do this. 2. Do that." on one line
    const numbered = parts[0].split(/\s(?=(?:step\s*)?\d{1,2}[.)]\s+[A-Z])/i).map(collapse).filter(Boolean)
    if (numbered.length > 1) parts = numbered
  }
  parts = parts.map((p) => p.replace(/^(?:step\s*)?\d{1,2}\s*[.):-]\s+/i, '').replace(/^[-•*]\s+/, '').trim()).filter(Boolean)
  const out: string[] = []
  for (const p of parts) {
    if (p.length <= 450) out.push(p)
    else out.push(...chunkSentences(p, 300))
  }
  return out
}

function chunkSentences(text: string, target: number): string[] {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
  const out: string[] = []
  let cur = ''
  for (const s of sentences) {
    if (cur && (cur + ' ' + s).length > target) {
      out.push(cur)
      cur = s
    } else cur = cur ? `${cur} ${s}` : s
  }
  if (cur) out.push(cur)
  return out
}

const NUM = String.raw`(\d+(?:[.,]\d+)?(?:\s+\d+/\d+)?|\d+/\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|half an?)`
const UNIT = String.raw`(hours?|hrs?|minutes?|mins?|seconds?|secs?)`
const TIMER_RE = new RegExp(`\\b${NUM}(?:\\s*(?:-|–|to|or)\\s*${NUM})?\\s*-?\\s*(?:(?:more|extra|further|additional)\\s+)?${UNIT}\\b`, 'gi')
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, 'half a': 0.5, 'half an': 0.5 }
const SKIP_BEFORE = /(?:up to|within|for up to|keeps? (?:for)?|lasts?|store[sd]? (?:for)?|refrigerate (?:for )?up to|every|per)\s*$/i

const VERBS: Record<string, string> = {
  simmer: 'simmer', boil: 'boil', bak: 'bake', roast: 'roast', fry: 'fry', fri: 'fry', saut: 'saute', rest: 'rest', chill: 'chill',
  marinat: 'marinate', cook: 'cook', steam: 'steam', grill: 'grill', broil: 'broil', proof: 'proof', ris: 'rise', cool: 'cool',
  freez: 'freeze', refrigerat: 'refrigerate', soak: 'soak', poach: 'poach', sear: 'sear', toast: 'toast', knead: 'knead',
  stir: 'stir', reduc: 'reduce', braise: 'braise', blanch: 'blanch', brown: 'brown', caramelis: 'caramelize', carameliz: 'caramelize',
  steep: 'steep', set: 'set', infus: 'infuse', drain: 'drain', microwav: 'microwave', heat: 'heat', warm: 'warm', whisk: 'whisk',
  mix: 'mix', blend: 'blend', stand: 'stand', sit: 'sit',
}
const VERB_RE = new RegExp(`\\b(${Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|')})(?:e|es|ed|d|ing|s)?\\b`, 'g')
function normalizeVerb(stem: string): string {
  return VERBS[stem] ?? 'timer'
}

function amount(s: string): number | null {
  const t = expandVulgar(s.toLowerCase().trim())
  if (t in WORDS) return WORDS[t]
  return parseNumber(t)
}

/** Timers mentioned in a step: "simmer for 10 minutes", "bake 25-30 min", "1 1/2 hours". */
export function detectTimers(text: string): StepTimer[] {
  const out: StepTimer[] = []
  TIMER_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TIMER_RE.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 14), m.index)
    if (SKIP_BEFORE.test(before)) continue
    const lo = amount(m[1])
    const hi = m[2] ? amount(m[2]) : null
    if (lo === null || lo <= 0) continue
    const u = m[3][0].toLowerCase()
    const mult = u === 'h' ? 3600 : u === 'm' ? 60 : 1
    const seconds = Math.round(lo * mult)
    const secondsMax = hi !== null && hi > lo ? Math.round(hi * mult) : null
    // the last cooking verb before it names the timer: "simmer", "bake", "rest"
    const before2 = text.slice(0, m.index).toLowerCase()
    const verbs = [...before2.matchAll(VERB_RE)]
    const label = verbs.length ? normalizeVerb(verbs[verbs.length - 1][1]) : 'timer'
    out.push({ label, seconds, secondsMax })
  }
  return out
}

/** Where `detectTimers` finds a timer in the text: character offsets and the matched words ("20 min"). Same rules, same skips. */
export function timerSpans(text: string): Array<{ start: number; end: number; text: string }> {
  const out: Array<{ start: number; end: number; text: string }> = []
  const re = new RegExp(TIMER_RE.source, TIMER_RE.flags)
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 14), m.index)
    if (SKIP_BEFORE.test(before)) continue
    const lo = amount(m[1])
    if (lo === null || lo <= 0) continue
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0] })
  }
  return out
}
