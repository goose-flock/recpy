// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Edit works on text: ingredients as one multiline text, one per line, with group headings; steps as
 * one multiline text, with `# Section` headings. This module is the round trip between a recipe and those fields.
 * Pure. Saving passes `{ line }` inputs so the repository parses each line once.
 */
import type { IngredientInput, RecipeInput, StepInput } from '../../data/repo/recipe'
import type { Recipe } from '../../data/types'
import { headingText, isIngredientHeading, parseIngredientBlock, parseIngredientLine } from '../../import/ingredient-line'
import { splitInstructionText, detectTimers } from '../../import/steps'
import type { ImportedRecipe } from '../../import/types'
import { collapse } from '../../lib/text'

export interface EditFields {
  title: string
  servings: string
  totalMinutes: string
  prepMinutes: string
  cookMinutes: string
  ingredients: string
  steps: string
  /** Comma separated. */
  tags: string
  notes: string
}

export const emptyFields = (): EditFields => ({ title: '', servings: '4', totalMinutes: '', prepMinutes: '', cookMinutes: '', ingredients: '', steps: '', tags: '', notes: '' })

const minutes = (sec: number | null): string => (sec ? String(Math.max(1, Math.round(sec / 60))) : '')

/** A heading line for a group: "Sauce:" (an `isIngredientHeading` line). */
function headingLine(group: string): string {
  const line = `${group.replace(/:\s*$/, '')}:`
  return isIngredientHeading(line) ? line : `For the ${group.replace(/:\s*$/, '')}:`
}

export function ingredientsToText(list: ReadonlyArray<{ group: string | null; raw: string }>): string {
  const out: string[] = []
  let group: string | null = null
  for (const i of list) {
    if (i.group !== group) {
      group = i.group
      if (group) out.push(headingLine(group))
    }
    out.push(i.raw)
  }
  return out.join('\n')
}

export function stepsToText(list: ReadonlyArray<{ section: string | null; text: string }>): string {
  const out: string[] = []
  let section: string | null = null
  for (const s of list) {
    if (s.section !== section) {
      section = s.section
      if (section) out.push(`# ${section}`)
    }
    out.push(s.text)
  }
  return out.join('\n')
}

/** A recipe as the Edit fields. */
export function recipeToText(r: Recipe): EditFields {
  return {
    title: r.title,
    servings: String(r.servings),
    totalMinutes: minutes(r.totalSec),
    prepMinutes: minutes(r.prepSec),
    cookMinutes: minutes(r.cookSec),
    ingredients: ingredientsToText(r.ingredients),
    steps: stepsToText(r.steps.map((s) => ({ section: s.section, text: s.instruction }))),
    tags: r.tags.join(', '),
    notes: r.notes ?? '',
  }
}

/** An unsaved import as the Edit fields (draft mode). */
export function importedToFields(r: ImportedRecipe): EditFields {
  return {
    title: r.title,
    servings: String(r.servings ?? 4),
    totalMinutes: minutes(r.totalSec),
    prepMinutes: minutes(r.prepSec),
    cookMinutes: minutes(r.cookSec),
    ingredients: ingredientsToText(r.ingredients.map((i) => ({ group: i.group, raw: i.parsed.raw }))),
    steps: stepsToText(r.steps),
    tags: r.tags.join(', '),
    notes: r.notes ?? '',
  }
}

export interface IngredientEntry {
  group: string | null
  line: string
}

/** The ingredient lines with the group heading each one sits under. Blank lines are skipped. */
export function parseIngredientsText(text: string): IngredientEntry[] {
  const out: IngredientEntry[] = []
  let group: string | null = null
  for (const raw of text.split('\n')) {
    const line = collapse(raw)
    if (!line) continue
    if (isIngredientHeading(line)) {
      group = headingText(line) || null
      continue
    }
    out.push({ group, line })
  }
  return out
}

export interface StepEntry {
  section: string | null
  text: string
}

/** The steps with their `# Section`. A paragraph or a numbered blob is split by `splitInstructionText`. */
export function parseStepsText(text: string): StepEntry[] {
  const out: StepEntry[] = []
  let section: string | null = null
  let chunk: string[] = []
  const flush = () => {
    if (!chunk.length) return
    for (const t of splitInstructionText(chunk.join('\n'))) out.push({ section, text: t })
    chunk = []
  }
  for (const raw of text.split('\n')) {
    const h = /^\s*#+\s*(.*)$/.exec(raw)
    if (h) {
      flush()
      section = collapse(h[1]) || null
    } else chunk.push(raw)
  }
  flush()
  return out
}

/** The ingredient lines whose parse is unsure (confidence under 0.6), as written. Edit lists them under the field. */
export function unsureLines(ingredientsText: string): string[] {
  return parseIngredientsText(ingredientsText)
    .filter((e) => parseIngredientLine(e.line).confidence < 0.6)
    .map((e) => e.line)
}

const toInt = (s: string, lo: number, hi: number): number | null => {
  const n = Math.round(Number(String(s).replace(',', '.').trim()))
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null
}

export type EditResult = { ok: true; input: RecipeInput } | { ok: false; error: string }

export const ERROR_NO_TITLE = 'Give it a title.'
export const ERROR_NO_CONTENT = 'Add at least one ingredient or step.'

const tagsOf = (s: string): string[] => [...new Set(s.split(',').map((t) => collapse(t).toLowerCase()).filter(Boolean))]

/** The fields as a repository input. */
export function textToRecipeInput(f: EditFields): EditResult {
  const title = collapse(f.title)
  if (!title) return { ok: false, error: ERROR_NO_TITLE }
  const ings = parseIngredientsText(f.ingredients)
  const steps = parseStepsText(f.steps)
  if (ings.length === 0 && steps.length === 0) return { ok: false, error: ERROR_NO_CONTENT }
  const total = toInt(f.totalMinutes, 1, 100000)
  const prep = toInt(f.prepMinutes, 1, 100000)
  const cook = toInt(f.cookMinutes, 1, 100000)
  const input: RecipeInput = {
    title,
    servings: toInt(f.servings, 1, 99) ?? 4,
    totalSec: total !== null ? total * 60 : prep !== null || cook !== null ? ((prep ?? 0) + (cook ?? 0)) * 60 : null,
    prepSec: prep !== null ? prep * 60 : null,
    cookSec: cook !== null ? cook * 60 : null,
    ingredients: ings.map((e): IngredientInput => ({ group: e.group, line: e.line })),
    steps: steps.map((s): StepInput => ({ text: s.text, section: s.section, timers: detectTimers(s.text) })),
    tags: tagsOf(f.tags),
    notes: f.notes.trim() || null,
  }
  return { ok: true, input }
}

/** A draft import with the user's edits applied: everything the import carried (source, URL, image, author) stays. */
export function fieldsToImported(base: ImportedRecipe, f: EditFields): { ok: true; recipe: ImportedRecipe } | { ok: false; error: string } {
  const parsed = textToRecipeInput(f)
  if (!parsed.ok) return parsed
  const groups = parseIngredientBlock(f.ingredients.split('\n'))
  return {
    ok: true,
    recipe: {
      ...base,
      title: parsed.input.title,
      servings: parsed.input.servings ?? base.servings,
      prepSec: parsed.input.prepSec ?? null,
      cookSec: parsed.input.cookSec ?? null,
      totalSec: parsed.input.totalSec ?? null,
      tags: parsed.input.tags ?? [],
      notes: parsed.input.notes ?? null,
      ingredients: groups.flatMap((g) => g.lines.map((p) => ({ group: g.heading, parsed: p }))),
      steps: (parsed.input.steps ?? []).map((s) => ({ section: s.section ?? null, text: s.text, timers: s.timers ?? [] })),
      warnings: [],
    },
  }
}
