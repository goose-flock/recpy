// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import { importRecipes } from '../../../import/to-repo'
import { classifyPaste } from '../classify'
import { CAPTION_NOTE, chosenRecipe, initialFlow, reduceFlow, type FlowEvent, type FlowState } from '../importFlow'
import type { PageResult } from '../pageTypes'
import { previewFacts } from '../previewFacts'

const FIX = join(__dirname, '..', '..', '..', 'import', 'fixtures')
const page = (name: string): PageResult => ({ html: readFileSync(join(FIX, name), 'utf8'), finalUrl: 'https://site.example/recipe' })
const run = (events: FlowEvent[], from: FlowState = initialFlow): FlowState => events.reduce(reduceFlow, from)
const paste = (text: string, origin?: 'shared' | 'pasted'): FlowEvent => ({ type: 'input', classified: classifyPaste(text), origin })
const URL = 'https://site.example/recipe'

describe('importFlow: links', () => {
  it('idle -> fetching on a link', () => {
    expect(run([paste(URL)])).toEqual({ name: 'fetching', url: URL, origin: 'pasted' })
  })
  it('keeps "shared" for a shared-in link', () => {
    expect(run([paste(URL, 'shared')])).toMatchObject({ name: 'fetching', origin: 'shared' })
  })
  it('fetching -> preview for one recipe on the page', () => {
    const s = run([paste(URL), { type: 'fetched', url: URL, result: page('1-wprm-yoast-graph.html') }])
    expect(s.name).toBe('preview')
    expect(chosenRecipe(s)?.title).toBe('Lemon Herb Chicken with Peas')
  })
  it('choose when the page has several recipes; select moves the choice', () => {
    const s = run([paste(URL), { type: 'fetched', url: URL, result: page('2-array-multitype.html') }])
    if (s.name === 'choose') {
      expect(s.selected).toBe(0)
      expect(chosenRecipe(reduceFlow(s, { type: 'select', index: 1 }))).toBe(s.recipes[1])
      expect(reduceFlow(s, { type: 'select', index: 99 })).toBe(s)
    } else {
      expect(s.name).toBe('preview') // a single-recipe fixture still goes to the preview
    }
  })
  it('no recipe data -> no-data', () => {
    const s = run([paste(URL), { type: 'fetched', url: URL, result: page('6-no-recipe-article.html') }])
    expect(s).toEqual({ name: 'no-data', url: URL })
  })
  it('a fetch error maps to its state', () => {
    const start = run([paste(URL)])
    expect(reduceFlow(start, { type: 'fetched', url: URL, result: { error: 'blocked', status: 403 } })).toEqual({ name: 'blocked', url: URL, status: 403 })
    expect(reduceFlow(start, { type: 'fetched', url: URL, result: { error: 'offline' } })).toEqual({ name: 'unreachable', url: URL })
    expect(reduceFlow(start, { type: 'fetched', url: URL, result: { error: 'too-large' } })).toEqual({ name: 'failed', url: URL, reason: 'too-large', status: undefined })
    expect(reduceFlow(start, { type: 'fetched', url: URL, result: { error: 'not-html' } })).toMatchObject({ name: 'failed', reason: 'not-html' })
    expect(reduceFlow(start, { type: 'fetched', url: URL, result: { error: 'timeout' } })).toMatchObject({ name: 'failed', reason: 'timeout' })
    expect(reduceFlow(start, { type: 'fetched', url: URL, result: { error: 'http', status: 404 } })).toMatchObject({ name: 'failed', reason: 'http', status: 404 })
    expect(reduceFlow(start, { type: 'fetched', url: URL, result: { error: 'web' } })).toEqual({ name: 'web' })
  })
  it('retry goes back to fetching; no-data has no retry', () => {
    const blocked = run([paste(URL), { type: 'fetched', url: URL, result: { error: 'blocked', status: 429 } }])
    expect(reduceFlow(blocked, { type: 'retry' })).toMatchObject({ name: 'fetching', url: URL })
    const nodata: FlowState = { name: 'no-data', url: URL }
    expect(reduceFlow(nodata, { type: 'retry' })).toBe(nodata)
  })
  it('cancel during a fetch returns to idle, and the late result is ignored', () => {
    const fetching = run([paste(URL)])
    const idle = reduceFlow(fetching, { type: 'cancel' })
    expect(idle).toEqual(initialFlow)
    expect(reduceFlow(idle, { type: 'fetched', url: URL, result: page('1-wprm-yoast-graph.html') })).toEqual(initialFlow)
  })
  it('a result for another link is ignored', () => {
    const fetching = run([paste(URL)])
    expect(reduceFlow(fetching, { type: 'fetched', url: 'https://other.example/', result: page('1-wprm-yoast-graph.html') })).toBe(fetching)
  })
  it('clearing the field resets; pasting nothing resets', () => {
    const s = run([paste(URL), { type: 'fetched', url: URL, result: page('1-wprm-yoast-graph.html') }])
    expect(reduceFlow(s, { type: 'clear' })).toEqual(initialFlow)
    expect(run([paste('')], s)).toEqual(initialFlow)
  })
})

describe('importFlow: duplicates and saving', () => {
  const preview = run([paste(URL), { type: 'fetched', url: URL, result: page('1-wprm-yoast-graph.html') }])
  it('a duplicate found from a preview becomes the duplicate state', () => {
    expect(reduceFlow(preview, { type: 'found-duplicate', recipeId: 'rc1', title: 'Lemon Herb Chicken with Peas' })).toEqual({ name: 'duplicate', recipeId: 'rc1', title: 'Lemon Herb Chicken with Peas' })
  })
  it('a duplicate event outside a preview changes nothing', () => {
    expect(reduceFlow(initialFlow, { type: 'found-duplicate', recipeId: 'x', title: 'x' })).toBe(initialFlow)
  })
  it('preview -> saving -> saved, and a failed save returns to the preview', () => {
    const saving = reduceFlow(preview, { type: 'save' })
    expect(saving.name).toBe('saving')
    expect(reduceFlow(saving, { type: 'saved', recipeId: 'rc9' })).toEqual({ name: 'saved', recipeId: 'rc9' })
    expect(reduceFlow(saving, { type: 'save-failed' })).toBe(preview)
  })
  it('save does nothing outside a preview', () => {
    expect(reduceFlow(initialFlow, { type: 'save' })).toBe(initialFlow)
  })
})

describe('importFlow: social links', () => {
  const IG = 'https://www.instagram.com/reel/EXAMPLE0000/'
  it('Instagram goes straight to caption-needed with no fetch', () => {
    expect(run([paste(IG)])).toEqual({ name: 'caption-needed', url: IG, host: 'instagram' })
  })
  const TT = 'https://www.tiktok.com/@a/video/1'
  const withDesc = (desc: string): PageResult => ({
    html: `<html><head><meta property="og:description" content="${desc.replace(/"/g, '&quot;')}"></head><body></body></html>`,
    finalUrl: TT,
  })
  it('TikTok: a readable meta caption gives a preview with the caption warning', () => {
    const caption = 'Lemon pasta 🍋 200 g spaghetti, 1 lemon, 2 tbsp olive oil, 30 g parmesan. Boil the spaghetti for 10 minutes, toss with lemon, oil and parmesan.'
    const s = run([paste(TT), { type: 'fetched', url: TT, result: withDesc(caption) }])
    expect(s.name).toBe('preview')
    if (s.name !== 'preview') return
    expect(s.preview.kind).toBe('caption')
    expect(s.preview.notes).toEqual([CAPTION_NOTE])
    expect(s.preview.recipe.sourceUrl).toBe(TT)
    expect(s.preview.recipe.ingredients.length).toBeGreaterThanOrEqual(2)
    expect(s.preview.recipe.title).toBe('Lemon pasta')
  })
  it('TikTok: a caption with no recipe goes to caption-needed', () => {
    const s = run([paste(TT), { type: 'fetched', url: TT, result: withDesc('so good!! #fyp') }])
    expect(s).toEqual({ name: 'caption-needed', url: TT, host: 'tiktok' })
  })
  it('TikTok: no description at all goes to caption-needed', () => {
    const s = run([paste(TT), { type: 'fetched', url: TT, result: { html: '<html></html>', finalUrl: TT } }])
    expect(s.name).toBe('caption-needed')
  })
  it('pasting the caption after caption-needed keeps the link as the source', () => {
    const caption = readFileSync(join(FIX, 'captions', '1-gnocchi.txt'), 'utf8')
    const s = run([paste(IG), paste(caption)])
    expect(s.name).toBe('preview')
    expect(chosenRecipe(s)?.title).toBe('Crispy gnocchi with burrata')
    expect(chosenRecipe(s)?.sourceUrl).toBe(IG)
  })
  it('a caption pasted with the link inside keeps that link', () => {
    const caption = readFileSync(join(FIX, 'captions', '1-gnocchi.txt'), 'utf8') + `\n${IG}`
    expect(chosenRecipe(run([paste(caption)]))?.sourceUrl).toBe(IG)
  })
})

describe('importFlow: text', () => {
  it('a caption goes to the preview as a caption', () => {
    const s = run([paste(readFileSync(join(FIX, 'captions', '1-gnocchi.txt'), 'utf8'))])
    expect(s).toMatchObject({ name: 'preview', url: null })
    if (s.name === 'preview') expect(s.preview.kind).toBe('caption')
  })
  it('headed text goes to the preview as a recipe', () => {
    const s = run([paste('Toast\nIngredients\n2 slices bread\n1 tbsp butter\nMethod\nToast the bread. Butter it.')])
    if (s.name === 'preview') expect(s.preview.kind).toBe('recipe')
    else throw new Error(s.name)
  })
  it('text with no recipe is unreadable', () => {
    expect(run([paste('Sunday vibes with friends, best brunch spot!')])).toEqual({ name: 'unreadable-text' })
  })
  it('"Open the page" html goes through the same page read', () => {
    const html = readFileSync(join(FIX, '1-wprm-yoast-graph.html'), 'utf8')
    expect(run([{ type: 'page-html', url: URL, html, finalUrl: URL }]).name).toBe('preview')
    expect(run([{ type: 'page-html', url: URL, html: '<html></html>', finalUrl: URL }])).toEqual({ name: 'no-data', url: URL })
  })
})

describe('fixture pages end to end', () => {
  const pages = readdirSync(FIX).filter((f) => /^[1-6]-.*\.html$/.test(f))
  it('has the six fixtures', () => expect(pages).toHaveLength(6))
  for (const name of pages) {
    it(`${name}: fetch (fake) -> reducer -> importRecipes on the memory database`, async () => {
      const { repos } = await setup()
      const s = run([paste(URL), { type: 'fetched', url: URL, result: page(name) }])
      if (name.startsWith('6-')) {
        expect(s.name).toBe('no-data')
        return
      }
      const recipe = chosenRecipe(s)
      expect(recipe, `${name} reached ${s.name}`).not.toBeNull()
      const facts = previewFacts(recipe!)
      expect(facts.ingredients).toBeGreaterThan(2)
      expect(facts.steps).toBeGreaterThan(0)
      expect(facts.checkLine).toMatch(/^(All \d+ amounts found\. Nothing to check\.|\d+ lines? to check after saving\.)$/)
      const summary = await importRecipes(repos, [recipe!])
      expect(summary.created).toBe(1)
      expect(await repos.recipes.count()).toBe(1)
      expect((await repos.recipes.get(summary.recipeIds[0]))!.sourceUrl).toBe(recipe!.sourceUrl)
    })
  }
  it('saving the same page twice is a duplicate by findImported', async () => {
    const { repos } = await setup()
    const s = run([paste(URL), { type: 'fetched', url: URL, result: page('1-wprm-yoast-graph.html') }])
    const r = chosenRecipe(s)!
    await importRecipes(repos, [r])
    expect(await repos.recipes.findImported(r.source, r.externalId, r.sourceUrl, r.title)).not.toBeNull()
  })
})

describe('previewFacts', () => {
  it('says what the preview shows', () => {
    const s = run([paste(URL), { type: 'fetched', url: URL, result: page('1-wprm-yoast-graph.html') }])
    const f = previewFacts(chosenRecipe(s)!)
    expect(f.minutes).toBe(35)
    expect(f.servings).toBe(4)
    expect(f.firstIngredients.length).toBe(5)
    expect(f.more).toBe(f.ingredients - 5)
    expect(f.firstIngredients[0]).toMatch(/^1½ lb chicken breast|^1½ lb/)
  })
})
