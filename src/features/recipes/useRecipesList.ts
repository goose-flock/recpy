// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The Recipes tab's data: pages of the A–Z list, the recently cooked rows, search and the filter. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { useRepos } from '../../app/_db'
import type { RecipeSummary } from '../../data/types'
import { recentlyCooked, type RecentRow } from './recentlyCooked'

export type RecipeFilter = 'all' | 'favourites' | 'under30'

export const PAGE = 50

export function useRecipesList() {
  const repos = useRepos()
  const [filter, setFilter] = useState<RecipeFilter>('all')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<RecipeSummary[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [recent, setRecent] = useState<RecentRow[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  // search is debounced 150 ms
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 150)
    return () => clearTimeout(t)
  }, [query])

  const q = useCallback(
    (offset: number) => ({
      order: 'title' as const,
      favorite: filter === 'favourites' ? true : undefined,
      maxMinutes: filter === 'under30' ? 30 : undefined,
      search: search || undefined,
      limit: PAGE,
      offset,
    }),
    [filter, search],
  )

  const reload = useCallback(async () => {
    const mine = ++seq.current
    try {
      const [first, count, cooked] = await Promise.all([repos.recipes.list(q(0)), repos.recipes.count(), repos.recipes.list({ order: 'cooked', limit: 12 })])
      if (mine !== seq.current) return
      setRows(first)
      setHasMore(first.length === PAGE)
      setTotal(count)
      setRecent(recentlyCooked(cooked, Date.now()))
      setError(null)
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : String(e))
    }
  }, [repos, q])

  const more = useCallback(async () => {
    if (!hasMore) return
    const mine = seq.current
    const offset = rows.length
    try {
      const next = await repos.recipes.list(q(offset))
      if (mine !== seq.current) return
      setRows((cur) => (cur.length === offset ? [...cur, ...next] : cur))
      setHasMore(next.length === PAGE)
    } catch {
      // the next scroll tries again
    }
  }, [hasMore, rows.length, repos, q])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  return { filter, setFilter, query, setQuery, search, rows, total, recent, hasMore, more, reload, error }
}
