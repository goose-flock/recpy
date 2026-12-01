// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Add flow as a pure reducer. The screen turns state changes into effects (fetch the page, look
 * for a duplicate, save) and feeds the results back as events, so every transition here is a plain function.
 */
import { importRecipesFromHtml } from '../../import/html-recipe'
import { importLooseText } from '../../import/loose-text'
import { importRecipeFromText } from '../../import/text-recipe'
import type { ImportedRecipe } from '../../import/types'
import { looksLikeRecipe, socialHost, type Classified, type SocialHost } from './classify'
import type { FetchError, PageResult } from './pageTypes'
import { metaDescription } from './socialMeta'

export type Origin = 'shared' | 'pasted'

export type PreviewKind = 'page' | 'caption' | 'recipe'

export interface Preview {
  recipe: ImportedRecipe
  origin: Origin
  kind: PreviewKind
  /** What to tell the user beside the recipe's own warnings ("Read from the post's caption ..."). */
  notes: string[]
}

export type FlowState =
  | { name: 'idle' }
  | { name: 'fetching'; url: string; origin: Origin }
  | { name: 'preview'; preview: Preview; url: string | null }
  | { name: 'choose'; recipes: ImportedRecipe[]; selected: number; url: string; origin: Origin }
  | { name: 'duplicate'; recipeId: string; title: string }
  | { name: 'caption-needed'; url: string; host: SocialHost }
  | { name: 'no-data'; url: string }
  | { name: 'blocked'; url: string; status?: number }
  | { name: 'unreachable'; url: string }
  | { name: 'failed'; url: string; reason: Exclude<FetchError, 'web' | 'blocked' | 'offline'>; status?: number }
  | { name: 'unreadable-text' }
  | { name: 'web' }
  | { name: 'saving'; from: FlowState }
  | { name: 'saved'; recipeId: string }

export type FlowEvent =
  | { type: 'input'; classified: Classified; origin?: Origin }
  | { type: 'fetched'; url: string; result: PageResult }
  | { type: 'page-html'; url: string; html: string; finalUrl: string }
  | { type: 'select'; index: number }
  | { type: 'found-duplicate'; recipeId: string; title: string }
  | { type: 'retry' }
  | { type: 'cancel' }
  | { type: 'clear' }
  | { type: 'save' }
  | { type: 'saved'; recipeId: string }
  | { type: 'save-failed' }

export const initialFlow: FlowState = { name: 'idle' }

export const CAPTION_NOTE = "Read from the post's caption, which can be cut short. Check the lines."

/** The recipe a state is about to save, or null when there is nothing to save. */
export function chosenRecipe(s: FlowState): ImportedRecipe | null {
  if (s.name === 'preview') return s.preview.recipe
  if (s.name === 'choose') return s.recipes[s.selected] ?? null
  return null
}

/** The end of a failed read; most offer Retry (not no-data, which offers Open the page). */
export const isFailure = (s: FlowState): boolean => s.name === 'blocked' || s.name === 'unreachable' || s.name === 'failed' || s.name === 'no-data'

function fromText(text: string, url: string | null, origin: Origin): FlowState {
  const headed = importRecipeFromText(text)
  const found = headed ?? importLooseText(text)
  if (!found) return { name: 'unreadable-text' }
  const kind: PreviewKind = headed || looksLikeRecipe(text) ? 'recipe' : 'caption'
  const recipe: ImportedRecipe = { ...found, sourceUrl: url ?? found.sourceUrl }
  return { name: 'preview', preview: { recipe, origin, kind, notes: [] }, url }
}

/** Recipes on a fetched page: JSON-LD or microdata, else (for a social post) the caption in the page's description. */
function fromPage(url: string, html: string, finalUrl: string, origin: Origin): FlowState {
  const social = socialHost(url)
  const { recipes } = importRecipesFromHtml(html, { url: finalUrl })
  if (recipes.length === 1) return { name: 'preview', preview: { recipe: recipes[0], origin, kind: 'page', notes: [] }, url }
  if (recipes.length > 1) return { name: 'choose', recipes, selected: 0, url, origin }
  if (social) {
    const desc = metaDescription(html)
    const loose = desc ? importLooseText(desc) : null
    if (loose && loose.ingredients.length >= 2 && loose.steps.length >= 1) {
      return { name: 'preview', preview: { recipe: { ...loose, sourceUrl: url }, origin, kind: 'caption', notes: [CAPTION_NOTE] }, url }
    }
    return { name: 'caption-needed', url, host: social }
  }
  return { name: 'no-data', url }
}

function afterFetch(url: string, result: PageResult, origin: Origin): FlowState {
  if ('error' in result) {
    switch (result.error) {
      case 'web':
        return { name: 'web' }
      case 'blocked':
        return { name: 'blocked', url, status: result.status }
      case 'offline':
        return { name: 'unreachable', url }
      default:
        return { name: 'failed', url, reason: result.error, status: result.status }
    }
  }
  return fromPage(url, result.html, result.finalUrl, origin)
}

export function reduceFlow(state: FlowState, e: FlowEvent): FlowState {
  switch (e.type) {
    case 'input': {
      const origin = e.origin ?? 'pasted'
      const c = e.classified
      if (c.kind === 'empty') return initialFlow
      if (c.kind === 'link') {
        const host = socialHost(c.url)
        // Instagram serves a login wall: do not even try
        if (host === 'instagram') return { name: 'caption-needed', url: c.url, host }
        return { name: 'fetching', url: c.url, origin }
      }
      // Pasting the caption after "copy its caption" keeps the post's link as the source
      const carried = state.name === 'caption-needed' ? state.url : null
      return fromText(c.text, c.url ?? carried, origin)
    }
    case 'fetched':
      return state.name === 'fetching' && state.url === e.url ? afterFetch(e.url, e.result, state.origin) : state
    case 'page-html':
      // "Open the page" returns the page as the browser built it
      return fromPage(e.url, e.html, e.finalUrl, 'pasted')
    case 'select':
      return state.name === 'choose' && e.index >= 0 && e.index < state.recipes.length ? { ...state, selected: e.index } : state
    case 'found-duplicate':
      return state.name === 'preview' || state.name === 'choose' ? { name: 'duplicate', recipeId: e.recipeId, title: e.title } : state
    case 'retry':
      if (state.name === 'blocked' || state.name === 'unreachable' || state.name === 'failed') return { name: 'fetching', url: state.url, origin: 'pasted' }
      return state
    case 'cancel':
      return state.name === 'fetching' ? initialFlow : state
    case 'clear':
      return initialFlow
    case 'save':
      return state.name === 'preview' || state.name === 'choose' ? { name: 'saving', from: state } : state
    case 'saved':
      return state.name === 'saving' ? { name: 'saved', recipeId: e.recipeId } : state
    case 'save-failed':
      return state.name === 'saving' ? state.from : state
  }
}
