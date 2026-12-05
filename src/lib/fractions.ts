// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Number parsing and formatting for recipe quantities: fractions, vulgar fractions, ranges, number words. */

export const VULGAR: Record<string, string> = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5',
  '⅙': '1/6', '⅚': '5/6', '⅐': '1/7', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅑': '1/9', '⅒': '1/10',
}
const VULGAR_RE = new RegExp(`[${Object.keys(VULGAR).join('')}]`, 'g')

/** Replace "1½" with "1 1/2" and "½" with "1/2". */
export function expandVulgar(s: string): string {
  return s.replace(new RegExp(`(\\d)\\s*([${Object.keys(VULGAR).join('')}])`, 'g'), (_, d: string, f: string) => `${d} ${VULGAR[f]}`)
    .replace(VULGAR_RE, (f) => VULGAR[f])
}

export const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, twenty: 20,
  half: 0.5, quarter: 0.25, couple: 2, few: 3,
}

/** Parse "3", "1.5", "1,5", "3/4", "1 1/2", "1-1/2". Null when it is not a plain number. */
export function parseNumber(text: string): number | null {
  const s = text.trim()
  if (!s) return null
  let m = /^(\d+)\s*[ -]\s*(\d+)\s*\/\s*(\d+)$/.exec(s)
  if (m) {
    const d = Number(m[3])
    return d === 0 ? null : Number(m[1]) + Number(m[2]) / d
  }
  m = /^(\d+)\s*\/\s*(\d+)$/.exec(s)
  if (m) {
    const d = Number(m[2])
    return d === 0 ? null : Number(m[1]) / d
  }
  // thousands separators: 1,000 or 1 000 or 1.000,5
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''))
  if (/^\d{1,3}(\.\d{3})+(,\d+)$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'))
  if (/^\d+,\d{1,2}$/.test(s) || /^\d+,\d{4,}$/.test(s)) return Number(s.replace(',', '.'))
  if (/^\d*\.?\d+$/.test(s) || /^\d+\.$/.test(s)) return Number(s)
  return null
}

/**
 * Format a quantity the way a cook reads it: "1 1/2", "3/4", "2". Snaps to eighths
 * (and thirds) when close, otherwise falls back to at most two decimals.
 */
export function formatQuantity(q: number): string {
  if (!Number.isFinite(q)) return ''
  if (q <= 0) return '0'
  if (q >= 10) return String(Number(q.toFixed(1)))
  const whole = Math.floor(q + 1e-9)
  const frac = q - whole
  const snaps: Array<[number, string]> = [
    [0, ''], [1 / 8, '1/8'], [1 / 6, '1/6'], [1 / 4, '1/4'], [1 / 3, '1/3'], [3 / 8, '3/8'], [1 / 2, '1/2'],
    [5 / 8, '5/8'], [2 / 3, '2/3'], [3 / 4, '3/4'], [7 / 8, '7/8'], [1, '#'],
  ]
  let best = snaps[0]
  for (const s of snaps) if (Math.abs(frac - s[0]) < Math.abs(frac - best[0])) best = s
  if (Math.abs(frac - best[0]) <= 0.035) {
    if (best[1] === '#') return String(whole + 1)
    if (best[1] === '') return String(whole)
    return whole > 0 ? `${whole} ${best[1]}` : best[1]
  }
  return String(Math.round(q * 100) / 100)
}

const INV_VULGAR: Record<string, string> = Object.fromEntries(Object.entries(VULGAR).map(([glyph, frac]) => [frac, glyph]))

/** The quantity as printed on a shopping list or recipe: `1 1/2` -> `1½`, `3/4` -> `¾`. A fraction with no glyph keeps its digits. */
export function formatQuantityPretty(q: number): string {
  return formatQuantity(q)
    .replace(/(\d+) (\d+\/\d+)/, (_m, w: string, f: string) => (INV_VULGAR[f] ? `${w}${INV_VULGAR[f]}` : `${w} ${f}`))
    .replace(/^(\d+\/\d+)$/, (_m, f: string) => INV_VULGAR[f] ?? f)
}
