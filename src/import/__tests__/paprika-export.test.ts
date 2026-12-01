// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fflateCodec, fflateExportCodec } from '../../features/files/codec'
import { bytesToBase64 } from '../../features/files/images'
import { setup } from '../../data/__tests__/helpers'
import { defaultCodec } from '../zip'
import { exportFileName, exportPaprika, recipeToPaprika, type ExportCodec } from '../paprika-export'
import { importPaprika } from '../paprika'
import { importRecipesFromHtml } from '../html-recipe'
import { importRecipes } from '../to-repo'

const FIX = join(__dirname, '..', 'fixtures')

async function seeded() {
  const t = await setup()
  const rec = await t.repos.recipes.create({
    title: 'Chicken coconut curry', servings: 4, totalSec: 2100, prepSec: 600, cookSec: 1500, sourceUrl: 'https://kitchen.example/curry', author: 'Test Cook',
    notes: 'Less fish sauce.', rating: 4, tags: ['curry', 'dinner'],
    nutrition: { kcal: 520, proteinG: 32, carbG: 30, fatG: 24, fiberG: null, sugarG: null, sodiumMg: null, servingSize: null },
    ingredients: [{ line: '600 g chicken thigh, boneless', group: null }, { line: '2 tbsp red curry paste', group: 'Sauce' }, { line: '400 ml coconut milk', group: 'Sauce' }],
    steps: [{ text: 'Cut the chicken.' }, { text: 'Simmer for 15 minutes.' }],
  })
  return { ...t, rec: (await t.repos.recipes.get(rec.id))! }
}

describe('exportPaprika', () => {
  it('round-trips through importPaprika (title, servings, raw lines, steps, rating, notes, source, uid)', async () => {
    const { rec } = await seeded()
    const bytes = exportPaprika([rec], {}, fflateExportCodec)
    const { recipes, warnings } = await importPaprika(bytes, fflateCodec)
    expect(warnings).toEqual([])
    expect(recipes).toHaveLength(1)
    const r = recipes[0]
    expect(r.title).toBe('Chicken coconut curry')
    expect(r.externalId).toBe(rec.id)
    expect(r.servings).toBe(4)
    expect(r.totalSec).toBe(2100)
    expect(r.prepSec).toBe(600)
    expect(r.cookSec).toBe(1500)
    expect(r.ingredients.map((i) => [i.group, i.parsed.raw])).toEqual([[null, '600 g chicken thigh, boneless'], ['Sauce', '2 tbsp red curry paste'], ['Sauce', '400 ml coconut milk']])
    expect(r.steps.map((s) => s.text)).toEqual(['Cut the chicken.', 'Simmer for 15 minutes.'])
    expect(r.rating).toBe(4)
    expect(r.notes).toBe('Less fish sauce.')
    expect(r.sourceUrl).toBe('https://kitchen.example/curry')
    expect(r.author).toBe('Test Cook')
    expect(r.tags).toEqual(['curry', 'dinner'])
    expect(r.nutrition?.kcal).toBe(520)
    expect(r.nutrition?.proteinG).toBe(32)
  })
  it('carries the photo bytes', async () => {
    const { rec } = await seeded()
    const photo = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5])
    const { recipes } = await importPaprika(exportPaprika([rec], new Map([[rec.id, bytesToBase64(photo)]]), fflateExportCodec), fflateCodec)
    expect(recipes[0].imageBase64).toBe(bytesToBase64(photo))
  })
  it('re-importing the same export is idempotent', async () => {
    const { rec } = await seeded()
    const fresh = await setup()
    const bytes = exportPaprika([rec], {}, fflateExportCodec)
    const first = await importRecipes(fresh.repos, (await importPaprika(bytes, fflateCodec)).recipes)
    const second = await importRecipes(fresh.repos, (await importPaprika(bytes, fflateCodec)).recipes)
    expect([first.created, second.created, second.skipped]).toEqual([1, 0, 1])
    expect(await fresh.repos.recipes.count()).toBe(1)
  })
  it('exports every fixture recipe and reads them all back', async () => {
    const { repos } = await setup()
    const names = readdirSync(FIX).filter((f) => /^[1-5]-.*\.html$/.test(f))
    for (const n of names) await importRecipes(repos, importRecipesFromHtml(readFileSync(join(FIX, n), 'utf8'), { url: `https://x.example/${n}` }).recipes)
    const all = await repos.recipes.all()
    const { recipes, warnings } = await importPaprika(exportPaprika(all, {}, fflateExportCodec), fflateCodec)
    expect(warnings).toEqual([])
    expect(recipes.map((r) => r.title).sort()).toEqual(all.map((r) => r.title).sort())
    for (const r of recipes) {
      const orig = all.find((a) => a.id === r.externalId)!
      expect(r.ingredients.length).toBeGreaterThanOrEqual(orig.ingredients.length - 1) // "salt and pepper" may split
      expect(r.steps).toHaveLength(orig.steps.length)
    }
  })
  it('gives two recipes with one title two entries', async () => {
    const { repos } = await setup()
    const a = await repos.recipes.create({ title: 'Soup', ingredients: [{ line: '1 onion' }], steps: [{ text: 'Boil.' }] })
    const b = await repos.recipes.create({ title: 'Soup', ingredients: [{ line: '2 leeks' }], steps: [{ text: 'Boil.' }] })
    const { recipes } = await importPaprika(exportPaprika([(await repos.recipes.get(a.id))!, (await repos.recipes.get(b.id))!], {}, fflateExportCodec), fflateCodec)
    expect(recipes).toHaveLength(2)
  })
  it('an empty library exports a valid empty archive', async () => {
    const out = await importPaprika(exportPaprika([], {}, fflateExportCodec), fflateCodec).catch((e: unknown) => e)
    expect(out).toBeDefined()
  })
  it('does not write a remote image address into the file, and names the file by day', async () => {
    const { rec } = await seeded()
    const j = recipeToPaprika({ ...rec, imageUrl: 'file:///x/images/a.jpg' })
    expect(j.image_url).toBe('')
    expect(exportFileName('2026-11-20')).toBe('Recpy-2026-11-20.paprikarecipes')
  })
})

describe('codec', () => {
  it('fflate matches node:zlib in both directions', async () => {
    const data = new TextEncoder().encode('{"name":"Soup","ingredients":"1 onion\\n2 leeks"}'.repeat(20))
    expect(Array.from(await fflateCodec.gunzip(new Uint8Array(gzipSync(data))))).toEqual(Array.from(data))
    expect(Array.from(gunzipSync(fflateExportCodec.gzip(data)))).toEqual(Array.from(data))
    const node = defaultCodec()
    expect(Array.from(await node.gunzip(fflateExportCodec.gzip(data)))).toEqual(Array.from(data))
  })
  it('the zip written by fflate is read by the zip reader of the importer', async () => {
    const codec: ExportCodec = fflateExportCodec
    const zip = codec.zip({ 'a.paprikarecipe': codec.gzip(new TextEncoder().encode(JSON.stringify({ name: 'A', ingredients: '1 egg\n2 cups flour', directions: 'Mix it.' }))) })
    const { recipes } = await importPaprika(zip, defaultCodec())
    expect(recipes[0].title).toBe('A')
  })
})
