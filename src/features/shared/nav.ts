// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Typed route builders and the params each route reads (the contract between screens).
 * Screens never build a path by hand: they call `routes.*` and read their params with the types below.
 */
import type { Href } from 'expo-router'
import type { UnitsMode } from './units'

export type RecipeParams = { id: string; units?: UnitsMode }
export type EditParams = { id?: string; draft?: '1' }
export type AddParams = { url?: string; text?: string }
export type PageParams = { url: string }
export type CookParams = { recipeId: string; entry?: string; servings?: string; units?: UnitsMode }
export type ListParams = { weekStart: string; days: string }
export type FinishParams = { session: string }

function withQuery(path: string, query: Record<string, string | number | undefined | null>): Href {
  const parts: string[] = []
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue
    parts.push(`${k}=${encodeURIComponent(String(v))}`)
  }
  return (parts.length ? `${path}?${parts.join('&')}` : path) as Href
}

export const routes = {
  tonight: (): Href => '/' as Href,
  recipes: (): Href => '/recipes' as Href,
  you: (): Href => '/you' as Href,
  appIcon: (): Href => '/app-icon' as Href,
  week: (): Href => '/week' as Href,
  list: (weekStart: string, days: readonly string[]): Href => withQuery('/list', { weekStart, days: days.join(',') }),
  recipe: (id: string, opts: { units?: UnitsMode } = {}): Href => withQuery(`/recipe/${encodeURIComponent(id)}`, { units: opts.units }),
  edit: (opts: { id?: string; draft?: boolean } = {}): Href => withQuery('/recipe/edit', { id: opts.id, draft: opts.draft ? '1' : undefined }),
  add: (opts: { url?: string; text?: string } = {}): Href => withQuery('/add', { url: opts.url, text: opts.text }),
  addFile: (): Href => '/add/file' as Href,
  page: (url: string): Href => withQuery('/add/page', { url }),
  cook: (recipeId: string, opts: { entryId?: string; servings?: number; units?: UnitsMode } = {}): Href =>
    withQuery(`/cook/${encodeURIComponent(recipeId)}`, { entry: opts.entryId, servings: opts.servings, units: opts.units }),
  finish: (sessionId: string): Href => withQuery('/cook/finish', { session: sessionId }),
}
