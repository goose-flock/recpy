// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Which ingredients a step names. Plural and case tolerant, whole words only,
 * multi-word items match as a phrase ("olive oil"), and "pan" never matches inside "pancetta".
 */
import { singularize } from '../../lib/item'

export interface NamedIngredient {
  item: string
  itemKey: string
}

/** Lower-case words with plurals folded, punctuation dropped. */
export function wordsOf(text: string): string[] {
  return (text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[a-z]+(?:['’][a-z]+)?/g) ?? []).map((w) => singularize(w.replace(/['’]s$/, '')))
}

/** The full phrases that name an ingredient: its display name and its item key, as word lists, longest first. */
function fullPhrasesOf(ing: NamedIngredient): string[][] {
  const seen = new Set<string>()
  const out: string[][] = []
  for (const src of [ing.item, ing.itemKey]) {
    const w = wordsOf(src)
    const k = w.join(' ')
    if (w.length && !seen.has(k)) {
      seen.add(k)
      out.push(w)
    }
  }
  return out.sort((a, b) => b.length - a.length)
}

/** Last words that name a kind of thing, not the thing: "powder" alone does not point at "baking powder". */
const GENERIC_HEADS = new Set(['powder', 'sauce', 'paste', 'juice', 'stock', 'broth', 'clove', 'leaf', 'flake', 'seed', 'zest', 'cube'])

/**
 * The phrases that name an ingredient, longest first: its display name and item key, and, when `all` (the recipe's
 * ingredients) is given, a shorter name a cook would write ("chicken" for "chicken thigh": the name without its last
 * word) as long as no other ingredient starts with the same words, and its head noun (the last word) when no other ingredient uses that word.
 */
export function phrasesOf(ing: NamedIngredient, all?: readonly NamedIngredient[]): string[][] {
  const out = fullPhrasesOf(ing)
  if (!all) return out
  const seen = new Set(out.map((p) => p.join(' ')))
  for (const full of [...out]) {
    if (full.length < 2) continue
    const short = full.slice(0, -1)
    const k = short.join(' ')
    if (seen.has(k)) continue
    const taken = all.some((o) => o !== ing && fullPhrasesOf(o).some((p) => p.length >= short.length && short.every((w, i) => p[i] === w)))
    if (taken) continue
    seen.add(k)
    out.push(short)
  }
  // The head noun alone ("tomatoes" for "cherry tomatoes", "burrata" for "fresh burrata"), unless another ingredient uses the word.
  for (const full of [...out]) {
    if (full.length < 2) continue
    const head = full[full.length - 1]
    if (head.length < 3 || GENERIC_HEADS.has(head) || seen.has(head)) continue
    if (all.some((o) => o !== ing && fullPhrasesOf(o).some((p) => p.includes(head)))) continue
    seen.add(head)
    out.push([head])
  }
  return out.sort((a, b) => b.length - a.length)
}

/** The length of the phrase when `words` starts with it at `at`, else 0. */
export function phraseAt(words: readonly string[], at: number, phrases: readonly string[][]): number {
  for (const p of phrases) {
    if (at + p.length > words.length) continue
    let ok = true
    for (let i = 0; i < p.length; i++) {
      if (words[at + i] !== p[i]) {
        ok = false
        break
      }
    }
    if (ok) return p.length
  }
  return 0
}

/** Does the step text name this ingredient? */
export function stepNames(stepText: string, ing: NamedIngredient, all?: readonly NamedIngredient[]): boolean {
  const words = wordsOf(stepText)
  const phrases = phrasesOf(ing, all)
  for (let i = 0; i < words.length; i++) if (phraseAt(words, i, phrases) > 0) return true
  return false
}

/** The ingredients a step names, in the recipe's order, at most `cap`. */
export function ingredientsForStep<T extends NamedIngredient>(stepText: string, ingredients: readonly T[], cap = 6): T[] {
  const out: T[] = []
  for (const ing of ingredients) {
    if (out.length >= cap) break
    if (stepNames(stepText, ing, ingredients)) out.push(ing)
  }
  return out
}
