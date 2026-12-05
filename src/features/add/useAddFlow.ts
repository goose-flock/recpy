// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Add's state machine plus its effects: fetch the link, look for a duplicate, fetch the thumbnail, save. */
import { useCallback, useEffect, useReducer, useState } from 'react'
import { useRepos } from '../../app/_db'
import { files } from '../files/files'
import { bytesToBase64, downloadImage } from '../files/images'
import { classifyPaste, type Classified } from './classify'
import { initialFlow, reduceFlow, chosenRecipe, type Origin } from './importFlow'
import { pageFetcher } from './fetchPage'
import { saveImported } from './saveImports'

export function useAddFlow() {
  const repos = useRepos()
  const [state, dispatch] = useReducer(reduceFlow, initialFlow)
  const [thumbOf, setThumbOf] = useState<{ url: string; data: string } | null>(null)

  // fetching: read the page, ignore a result that arrives after Cancel (the reducer drops it)
  const fetchingUrl = state.name === 'fetching' ? state.url : null
  useEffect(() => {
    if (!fetchingUrl) return
    const ctrl = new AbortController()
    void pageFetcher.fetch(fetchingUrl, { signal: ctrl.signal }).then((result) => dispatch({ type: 'fetched', url: fetchingUrl, result }))
    return () => ctrl.abort()
  }, [fetchingUrl])

  // a preview or the chosen one of several: is it already in the library?
  const recipe = chosenRecipe(state)
  useEffect(() => {
    if (!recipe) return
    let live = true
    void (async () => {
      const dup = await repos.recipes.findImported(recipe.source, recipe.externalId, recipe.sourceUrl, recipe.title)
      if (live && dup) dispatch({ type: 'found-duplicate', recipeId: dup, title: recipe.title })
    })()
    return () => {
      live = false
    }
  }, [repos, recipe])

  // the page's picture, in memory only, for the preview thumbnail (never a file, never drawn from the web address)
  const imageUrl = recipe?.imageUrl ?? null
  useEffect(() => {
    if (!imageUrl || !/^https?:/i.test(imageUrl)) return
    let live = true
    void downloadImage(imageUrl).then((got) => {
      if (live && got) setThumbOf({ url: imageUrl, data: `data:image/${got.ext === 'jpg' ? 'jpeg' : got.ext};base64,${bytesToBase64(got.bytes)}` })
    })
    return () => {
      live = false
    }
  }, [imageUrl])

  const input = useCallback((c: Classified, origin: Origin = 'pasted') => dispatch({ type: 'input', classified: c, origin }), [])
  const inputText = useCallback((text: string, origin: Origin = 'pasted') => dispatch({ type: 'input', classified: classifyPaste(text), origin }), [])

  /** Saves the chosen recipe and resolves with its id (null when nothing was saved). */
  const save = useCallback(async (): Promise<string | null> => {
    const r = chosenRecipe(state)
    if (!r) return null
    dispatch({ type: 'save' })
    try {
      const { summary, imagesDone } = await saveImported(repos, files, [r], r.warnings)
      // give the page photo a moment, so the recipe opens with it
      await Promise.race([imagesDone, new Promise((res) => setTimeout(res, 4000))])
      const id = summary.recipeIds[0] ?? null
      if (id) dispatch({ type: 'saved', recipeId: id })
      else dispatch({ type: 'save-failed' })
      return id
    } catch {
      dispatch({ type: 'save-failed' })
      return null
    }
  }, [repos, state])

  const thumb = thumbOf && thumbOf.url === imageUrl ? thumbOf.data : null
  return { state, dispatch, input, inputText, thumb, save }
}
