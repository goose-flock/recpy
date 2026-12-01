// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import type { Recipe } from '../../../data/types'
import { anyApprox, historyLine, ingredientRows, macrosLine, methodRows, ratingLine, recipeToInput, shareText, sourceLabel, totalMinutes } from '../recipeModel'

async function curry(): Promise<{ r: Recipe; repos: Awaited<ReturnType<typeof setup>>['repos'] }> {
  const { repos } = await setup()
  const rec = await repos.recipes.create({
    title: 'Chicken coconut curry', servings: 4, totalSec: 2100, sourceUrl: 'https://www.kitchen.example/curry', source: 'jsonld', notes: 'Less fish sauce.',
    ingredients: [
      { line: '600 g chicken thigh, boneless' }, { line: '1 onion, diced' }, { line: '3 garlic cloves' }, { line: '2 tbsp red curry paste' },
      { line: '400 ml coconut milk' }, { line: '4 cups baby spinach' }, { line: '1 cup flour, optional', group: 'Thickener' },
    ],
    steps: [{ text: 'Cut 600 g chicken into bite-size pieces. Pat dry.' }, { text: 'Add 400 ml coconut milk and simmer 15 minutes.', section: 'Curry' }],
  })
  return { r: (await repos.recipes.get(rec.id))!, repos }
}

describe('sourceLabel', () => {
  it('the host in caps with an arrow for a link', () => {
    expect(sourceLabel({ source: 'jsonld', sourceUrl: 'https://www.kitchen.example/curry' })).toEqual({ text: 'KITCHEN.EXAMPLE ↗', url: 'https://www.kitchen.example/curry' })
  })
  it('PASTED, TYPED and PAPRIKA have no link', () => {
    expect(sourceLabel({ source: 'text', sourceUrl: null })).toEqual({ text: 'PASTED', url: null })
    expect(sourceLabel({ source: 'manual', sourceUrl: null })).toEqual({ text: 'TYPED', url: null })
    expect(sourceLabel({ source: 'paprika', sourceUrl: 'https://x.example/r' })).toEqual({ text: 'PAPRIKA', url: null })
  })
  it('a pasted caption that kept its post link shows the host', () => {
    expect(sourceLabel({ source: 'text', sourceUrl: 'https://www.tiktok.com/@a/video/1' }).text).toBe('TIKTOK.COM ↗')
  })
  it('only http and https addresses become a link', () => {
    expect(sourceLabel({ source: 'jsonld', sourceUrl: 'HTTP://kitchen.example/curry' }).url).toBe('HTTP://kitchen.example/curry')
    for (const bad of ['javascript:alert(1)', 'intent://x.example/#Intent;scheme=https;end', 'file:///sdcard/a.html', 'content://x/y']) {
      expect(sourceLabel({ source: 'jsonld', sourceUrl: bad }).url).toBeNull()
    }
    expect(sourceLabel({ source: 'jsonld', sourceUrl: 'file:///sdcard/a.html' }).text).not.toContain('↗')
  })
})

describe('ingredientRows', () => {
  it('metric: amounts, names with prep, group headings once', async () => {
    const { r } = await curry()
    const rows = ingredientRows(r, 4, 'metric')
    expect(rows[0]).toMatchObject({ amount: { text: '600', unit: 'g', approx: false }, name: 'Chicken thigh, boneless', sub: null, check: false })
    expect(rows[1].name).toBe('Onion, diced')
    expect(rows[3].amount).toMatchObject({ text: '2', unit: 'tbsp' })
    expect(rows[4].amount).toMatchObject({ text: '400', unit: 'ml' })
    expect(rows.filter((x) => x.heading).map((x) => x.heading)).toEqual(['Thickener'])
  })
  it('flour in cups goes to approx grams with "from 1 cup"; baby spinach (no density) stays', async () => {
    const { r } = await curry()
    const rows = ingredientRows(r, 4, 'metric')
    const flour = rows[6]
    expect(flour.amount.approx).toBe(true)
    expect(flour.sub).toMatch(/^from 1 cup · optional$/)
    expect(rows[5].amount).toMatchObject({ text: '4', unit: 'cups', approx: false })
    expect(anyApprox(rows)).toBe(true)
  })
  it('us: 600 g becomes 1⅓ lb with "from 600 g"', async () => {
    const { r } = await curry()
    const row = ingredientRows(r, 4, 'us')[0]
    expect(row.amount).toMatchObject({ text: '1⅓', unit: 'lb' })
    expect(row.sub).toBe('from 600 g')
  })
  it('servings + rescales the amounts on screen', async () => {
    const { r } = await curry()
    expect(ingredientRows(r, 8, 'written')[0].amount).toMatchObject({ text: '1200', unit: 'g' })
    expect(Number(ingredientRows(r, 2, 'written')[0].amount.text)).toBe(300)
  })
  it('an unsure line shows its raw text and CHECK', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create({ title: 'Odd', ingredients: [{ line: '3' }, { line: '1 egg' }], steps: [{ text: 'x' }] })
    const rows = ingredientRows((await repos.recipes.get(rec.id))!, 4, 'written')
    const odd = rows.find((x) => x.check)
    expect(odd?.sub).toBe('3')
    expect(rows.filter((x) => x.check)).toHaveLength(1)
  })
})

describe('methodRows', () => {
  it('numbers the steps, keeps a section once, scales amounts in the text', async () => {
    const { r } = await curry()
    const rows = methodRows(r, 4, 'us')
    expect(rows.map((x) => x.n)).toEqual(['01', '02'])
    expect(rows[1].section).toBe('Curry')
    const amounts = rows[0].segments.filter((s) => s.kind === 'amount')
    expect(amounts[0]).toMatchObject({ text: '1⅓', unit: 'lb' })
    expect(rows[1].segments.some((s) => s.kind === 'timer')).toBe(true)
  })
  it('half the servings halves the amount in the step', async () => {
    const { r } = await curry()
    const a = methodRows(r, 2, 'written')[0].segments.find((s) => s.kind === 'amount')
    expect(a).toMatchObject({ text: '300', unit: 'g' })
  })
})

describe('lines', () => {
  it('total minutes: total, else prep + cook', () => {
    expect(totalMinutes({ totalSec: 2100, prepSec: null, cookSec: null })).toBe(35)
    expect(totalMinutes({ totalSec: null, prepSec: 600, cookSec: 900 })).toBe(25)
    expect(totalMinutes({ totalSec: null, prepSec: null, cookSec: null })).toBeNull()
  })
  it('history and rating', () => {
    expect(historyLine(0, null)).toBeNull()
    expect(historyLine(1, new Date(2026, 10, 12, 18).getTime())).toBe('Cooked 1 time · last 12 Nov')
    expect(historyLine(3, new Date(2026, 10, 12, 18).getTime())).toBe('Cooked 3 times · last 12 Nov')
    expect(ratingLine({ rating: 4, source: 'paprika' })).toBe('Rated 4/5 in Paprika')
    expect(ratingLine({ rating: 4, source: 'manual' })).toBeNull()
  })
  it('macros: estimated says fair estimate, declared says so, none is hidden', async () => {
    const { r } = await curry()
    expect(macrosLine(r)).toMatch(/^About \d+ kcal · \d+ g protein a serving · (fair|rough) estimate$/)
    expect(macrosLine({ ...r, nutrition: { kcal: 520, proteinG: 32, carbG: 30, fatG: 24, fiberG: null, sugarG: null, sodiumMg: null, servingSize: null } })).toBe('520 kcal · 32 g protein a serving · as the recipe says')
    expect(macrosLine({ ...r, ingredients: [], nutrition: null })).toBeNull()
  })
})

describe('share text and Undo copy', () => {
  it('shares title, ingredients and steps in the units shown', async () => {
    const { r } = await curry()
    const t = shareText(r, 4, 'metric')
    expect(t.split('\n')[0]).toBe('Chicken coconut curry')
    expect(t).toMatch(/Ingredients\n600 g chicken thigh, boneless/)
    expect(t).toMatch(/Thickener:\n/)
    expect(t).toMatch(/1\. Cut 600 g chicken/)
    expect(t).toContain('https://www.kitchen.example/curry')
  })
  it('recreating from the in-memory copy brings the same recipe back', async () => {
    const { r, repos } = await curry()
    await repos.recipes.remove(r.id)
    expect(await repos.recipes.get(r.id)).toBeNull()
    const back = await repos.recipes.create(recipeToInput(r))
    expect(back.title).toBe(r.title)
    expect(back.ingredients.map((i) => [i.raw, i.group, i.quantity, i.unit])).toEqual(r.ingredients.map((i) => [i.raw, i.group, i.quantity, i.unit]))
    expect(back.steps.map((s) => [s.instruction, s.section])).toEqual(r.steps.map((s) => [s.instruction, s.section]))
    expect(back.notes).toBe(r.notes)
    expect(back.sourceUrl).toBe(r.sourceUrl)
  })
})
