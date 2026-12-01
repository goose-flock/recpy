// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import { emptyRecipe, type ImportedRecipe } from '../../../import/types'
import { parseIngredientLine } from '../../../import/ingredient-line'
import type { Files } from '../../files/types'
import { saveImported } from '../saveImports'

const recipe = (title: string, extra: Partial<ImportedRecipe> = {}): ImportedRecipe => ({
  ...emptyRecipe('jsonld'),
  title,
  sourceUrl: `https://x.example/${title}`,
  servings: 2,
  ingredients: [{ group: null, parsed: parseIngredientLine('1 egg') }],
  steps: [{ section: null, text: 'Fry it.', timers: [] }],
  ...extra,
})

function fakeFiles(result: string | null | 'throw'): Files & { calls: Array<{ id: string; source: unknown }> } {
  const calls: Array<{ id: string; source: unknown }> = []
  return {
    calls,
    saveImage: async (id, source) => {
      calls.push({ id, source })
      if (result === 'throw') throw new Error('disk')
      return result === null ? null : `${result}${id}.jpg`
    },
    readPicked: async () => null,
    shareExport: async () => {},
    removeImage: async () => {},
    clearImages: async () => {},
    pickPhoto: async () => null,
    saveOwnPhoto: async () => null,
  }
}

describe('saveImported', () => {
  it('saves the recipe without the remote address, then sets the stored file', async () => {
    const { repos } = await setup()
    const files = fakeFiles('file:///docs/images/')
    const { summary, imagesDone } = await saveImported(repos, files, [recipe('Soup', { imageUrl: 'https://x.example/soup.jpg' })])
    expect(summary.created).toBe(1)
    const id = summary.recipeIds[0]
    // before the picture arrives the recipe never holds the remote address
    expect((await repos.recipes.get(id))!.imageUrl === 'https://x.example/soup.jpg').toBe(false)
    await imagesDone
    expect((await repos.recipes.get(id))!.imageUrl).toBe(`file:///docs/images/${id}.jpg`)
    expect(files.calls).toEqual([{ id, source: { url: 'https://x.example/soup.jpg' } }])
  })
  it('a failed picture leaves the recipe without one', async () => {
    const { repos } = await setup()
    for (const result of [null, 'throw'] as const) {
      const { summary, imagesDone } = await saveImported(repos, fakeFiles(result), [recipe(`Soup ${result}`, { imageUrl: 'https://x.example/a.jpg' })])
      await imagesDone
      expect((await repos.recipes.get(summary.recipeIds[0]))!.imageUrl ?? null).toBeNull()
    }
  })
  it('a Paprika photo goes through as base64', async () => {
    const { repos } = await setup()
    const files = fakeFiles('file:///docs/images/')
    const { summary, imagesDone } = await saveImported(repos, files, [recipe('Cake', { source: 'paprika', externalId: 'u1', imageBase64: 'QUJD' })])
    await imagesDone
    expect(files.calls[0].source).toEqual({ base64: 'QUJD' })
    expect((await repos.recipes.get(summary.recipeIds[0]))!.imageUrl).toContain('/images/')
  })
  it('does not fetch a picture for a duplicate or when there is none', async () => {
    const { repos } = await setup()
    const files = fakeFiles('file:///docs/images/')
    const r = recipe('Stew', { imageUrl: 'https://x.example/s.jpg' })
    await (await saveImported(repos, files, [r])).imagesDone
    expect(files.calls).toHaveLength(1)
    const again = await saveImported(repos, files, [r, recipe('Plain')])
    await again.imagesDone
    expect(again.summary.skipped).toBe(1)
    expect(again.summary.created).toBe(1)
    expect(files.calls).toHaveLength(1)
  })
  it('never stores a remote address, with or without a file seam', async () => {
    const { repos } = await setup()
    const { summary, imagesDone } = await saveImported(repos, fakeFiles(null), [recipe('Pie', { imageUrl: 'https://tracker.example/pixel.jpg' })])
    await imagesDone
    expect(JSON.stringify(await repos.recipes.get(summary.recipeIds[0]))).not.toContain('tracker.example')
  })
})
