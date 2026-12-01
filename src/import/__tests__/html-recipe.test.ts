// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { importRecipesFromHtml } from '../html-recipe'
import { parseHtml, findAll, textOf } from '../html'
import { parseLooseJson } from '../jsonld'
import { parseDurationText, parseIsoDuration, parseYield } from '../schema-recipe'
import { detectTimers, splitInstructionText } from '../steps'

const fx = (name: string) => readFileSync(join(__dirname, '..', 'fixtures', name), 'utf8')

describe('fixture 1: Yoast @graph + WP Recipe Maker', () => {
  const { recipes, warnings } = importRecipesFromHtml(fx('1-wprm-yoast-graph.html'), { url: 'https://skillet.example/lemon-herb-chicken/' })
  const r = recipes[0]
  it('finds exactly the recipe inside the graph', () => {
    expect(recipes).toHaveLength(1)
    expect(r.source).toBe('jsonld')
    expect(r.title).toBe('Lemon Herb Chicken with Peas')
    expect(warnings).toEqual([])
  })
  it('resolves the author by @id and takes the first image', () => {
    expect(r.author).toBe('Alex Example')
    expect(r.imageUrl).toBe('https://skillet.example/wp-content/uploads/lemon-chicken.jpg')
  })
  it('reads yield, times, category, cuisine, keywords', () => {
    expect(r.servings).toBe(4)
    expect(r.prepSec).toBe(600)
    expect(r.cookSec).toBe(1500)
    expect(r.totalSec).toBe(2100)
    expect(r.category).toEqual(['Dinner'])
    expect(r.cuisine).toEqual(['Italian'])
    expect(r.tags).toEqual(['lemon chicken', 'cream sauce', 'one pan dinner'])
  })
  it('parses ingredients', () => {
    expect(r.ingredients).toHaveLength(12) // "salt and pepper" becomes two lines
    const first = r.ingredients[0].parsed
    expect(first).toMatchObject({ quantity: 1.5, unit: 'lb', itemKey: 'chicken breast' })
    expect(first.alt).toBeNull()
    expect(r.ingredients[3].parsed.item).toBe('Salt')
    expect(r.ingredients[3].parsed.quantity).toBeNull()
    expect(r.ingredients[4].parsed.itemKey).toBe('pepper')
  })
  it('keeps sections and decodes entities in steps', () => {
    expect(r.steps).toHaveLength(4)
    expect(r.steps[0].section).toBe('Cook the chicken')
    expect(r.steps[2].section).toBe('Make the sauce')
    expect(r.steps[1].text).toContain('165°F')
    expect(r.steps[2].text).toContain('sauté')
  })
  it('finds timers in steps', () => {
    expect(r.steps[1].timers).toEqual([{ label: 'sear', seconds: 300, secondsMax: 360 }].map((t) => ({ ...t, label: expect.any(String) })))
    expect(r.steps[2].timers.map((t) => t.seconds)).toEqual([30, 240])
  })
  it('reads declared nutrition', () => {
    expect(r.nutrition).toMatchObject({ kcal: 612, proteinG: 46, carbG: 9, fatG: 43, fiberG: 2, sodiumMg: 780 })
  })
  it('records the source url', () => {
    expect(r.sourceUrl).toBe('https://skillet.example/lemon-herb-chicken/')
  })
})

describe('fixture 2: top-level array, multi-type, metric units', () => {
  const { recipes } = importRecipesFromHtml(fx('2-array-multitype.html'))
  const r = recipes[0]
  it('picks the Recipe out of [Recipe+NewsArticle, BreadcrumbList]', () => {
    expect(recipes).toHaveLength(1)
    expect(r.title).toBe('Ripe Banana Loaf')
    expect(r.author).toBe('Dana Example')
    expect(r.description).toBe('A soft loaf made with very ripe bananas and a little cinnamon.')
  })
  it('reads P0DT durations and a yield with a label', () => {
    expect(r.prepSec).toBe(900)
    expect(r.cookSec).toBe(3300)
    expect(r.totalSec).toBe(4200)
    expect(r.servings).toBe(1)
    expect(r.yieldLabel).toMatch(/loaf/)
  })
  it('reads a unicode fraction, a mixed number and optional ingredients', () => {
    const q = r.ingredients.map((i) => i.parsed.quantity)
    expect(q).toEqual([250, 1, 0.5, 100, 120, 2, 3, 1.5, 60])
    expect(r.ingredients[8].parsed.optional).toBe(true)
    expect(r.ingredients[6].parsed.itemKey).toBe('banana')
    expect(r.ingredients[0].parsed).toMatchObject({ unit: 'g', itemKey: 'flour' })
  })
  it('splits steps and finds timers incl. ranges', () => {
    expect(r.steps).toHaveLength(3)
    expect(r.steps[2].timers[0]).toMatchObject({ seconds: 3000, secondsMax: 3300 })
    expect(r.steps[2].timers[1]).toMatchObject({ seconds: 900 })
  })
  it('reads nutrition with "calories" text', () => {
    expect(r.nutrition).toMatchObject({ kcal: 290, proteinG: 5, carbG: 44, fatG: 11 })
  })
  it('reads image objects', () => {
    expect(r.imageUrl).toBe('https://loafnotes.example/img/banana-loaf.jpg')
  })
})

describe('fixture 3: malformed JSON-LD (CDATA, raw newline, trailing comma) + junk block', () => {
  const { recipes, warnings } = importRecipesFromHtml(fx('3-malformed-json.html'))
  const r = recipes[0]
  it('repairs and reads the recipe', () => {
    expect(recipes).toHaveLength(1)
    expect(r.title).toBe('Slow beef ragu with bay')
    expect(r.ingredients).toHaveLength(14)
    expect(r.description).toContain('Serve with pappardelle')
  })
  it('warns about the unreadable second block', () => {
    expect(warnings.some((w) => w.includes('block 2'))).toBe(true)
  })
  it('reads "Serves 6", metric units and tinned tomatoes', () => {
    expect(r.servings).toBe(6)
    const tomatoes = r.ingredients[6].parsed
    expect(tomatoes).toMatchObject({ quantity: 2, unit: 'can', itemKey: 'canned tomato' })
    expect(tomatoes.package).toEqual({ quantity: 400, unit: 'g' })
    expect(r.ingredients[4].parsed.itemKey).toBe('garlic')
    expect(r.ingredients[4].parsed).toMatchObject({ quantity: 3, unit: 'clove' })
  })
  it('strips html from steps and finds hours', () => {
    expect(r.steps[0].text.startsWith('Warm the oil')).toBe(true)
    expect(r.steps[0].text).not.toContain('<p>')
    expect(r.steps[2].timers[0].seconds).toBe(3 * 3600)
    expect(r.cookSec).toBe(3 * 3600)
  })
  it('reads "21 grams fat" style nutrition', () => {
    expect(r.nutrition).toMatchObject({ kcal: 711, fatG: 21, carbG: 78, proteinG: 52 })
  })
})

describe('fixture 4: microdata only', () => {
  const { recipes } = importRecipesFromHtml(fx('4-microdata-blog.html'))
  const r = recipes[0]
  it('reads the recipe', () => {
    expect(recipes).toHaveLength(1)
    expect(r.source).toBe('microdata')
    expect(r.title).toBe('Oat Berry Muffins')
    expect(r.author).toBe('Priya Example')
    expect(r.imageUrl).toBe('https://muffinnotes.example/photos/muffins.jpg')
  })
  it('reads times from meta and time elements, and the yield', () => {
    expect(r.prepSec).toBe(900)
    expect(r.cookSec).toBe(1320)
    expect(r.totalSec).toBe(2220)
    expect(r.servings).toBe(12)
    expect(r.yieldLabel).toBe('muffins')
  })
  it('reads ingredients and list-item steps', () => {
    expect(r.ingredients).toHaveLength(9)
    expect(r.ingredients[0].parsed).toMatchObject({ quantity: 1.5, unit: 'cup', itemKey: 'oat' })
    expect(r.steps).toHaveLength(4)
    expect(r.steps[3].timers[0]).toMatchObject({ seconds: 1200, secondsMax: 1320 })
  })
  it('reads nested nutrition scope', () => {
    expect(r.nutrition).toMatchObject({ kcal: 198, fatG: 7, carbG: 30, proteinG: 5 })
  })
})

describe('fixture 5: legacy data-vocabulary.org microdata', () => {
  const { recipes } = importRecipesFromHtml(fx('5-legacy-data-vocabulary.html'))
  const r = recipes[0]
  it('reads name, summary, photo, yield', () => {
    expect(recipes).toHaveLength(1)
    expect(r.title).toBe("Potato and Cheese Pierogi")
    expect(r.description).toContain('Polish filled dumplings')
    expect(r.imageUrl).toBe('/photos/pierogi.jpg')
    expect(r.servings).toBe(6)
  })
  it('joins amount and name, with decimal commas', () => {
    expect(r.ingredients).toHaveLength(8)
    expect(r.ingredients[0].parsed).toMatchObject({ quantity: 500, unit: 'g', itemKey: 'flour' })
    expect(r.ingredients[2].parsed).toMatchObject({ quantity: 2.5, unit: 'dl' })
    expect(r.ingredients[5].parsed.item).toMatch(/farmer's cheese/)
  })
  it('turns paragraphs into steps', () => {
    expect(r.steps).toHaveLength(4)
    expect(r.steps[0].timers[0].seconds).toBe(1200)
    expect(r.steps[3].timers[0].seconds).toBe(180)
  })
  it('sums total time from prep and cook', () => {
    expect(r.prepSec).toBe(3600)
    expect(r.totalSec).toBe(4800)
  })
})

describe('pages without a recipe', () => {
  it('returns nothing and says why', () => {
    const { recipes, warnings } = importRecipesFromHtml(fx('6-no-recipe-article.html'))
    expect(recipes).toEqual([])
    expect(warnings.join(' ')).toMatch(/no recipe found/)
  })
  it('never throws on junk', () => {
    for (const s of ['', '<', '<<<>>>', '<script type="application/ld+json">{</script>', '<div itemscope itemtype="http://schema.org/Recipe">', 'plain text', '<a href="x" ']) {
      expect(() => importRecipesFromHtml(s)).not.toThrow()
    }
  })
})

describe('html parser', () => {
  it('handles unclosed li and p, void tags and attributes', () => {
    const root = parseHtml('<ul><li class=a>one<li data-x="2">two<br>three</ul><p>a<p>b<img src=x.png>')
    expect(findAll(root, (n) => n.tag === 'li')).toHaveLength(2)
    expect(textOf(findAll(root, (n) => n.tag === 'li')[1])).toBe('two\nthree')
    expect(findAll(root, (n) => n.tag === 'p')).toHaveLength(2)
    expect(findAll(root, (n) => n.tag === 'img')[0].attrs.src).toBe('x.png')
  })
  it('keeps script content raw', () => {
    const root = parseHtml('<script>var a = "<div>";</script><div>x</div>')
    expect(findAll(root, (n) => n.tag === 'div')).toHaveLength(1)
  })
})

describe('durations, yields and loose JSON', () => {
  it('parses ISO durations', () => {
    expect(parseIsoDuration('PT1H15M')).toBe(4500)
    expect(parseIsoDuration('PT90M')).toBe(5400)
    expect(parseIsoDuration('P0DT0H30M')).toBe(1800)
    expect(parseIsoDuration('P1DT2H')).toBe(93600)
    expect(parseIsoDuration('PT45S')).toBe(45)
    expect(parseIsoDuration('PT0M')).toBeNull()
    expect(parseIsoDuration('soon')).toBeNull()
    expect(parseIsoDuration('P')).toBeNull()
  })
  it('parses human durations', () => {
    expect(parseDurationText('1 hr 5 mins')).toBe(3900)
    expect(parseDurationText('20 min')).toBe(1200)
    expect(parseDurationText('1 hour 30 minutes')).toBe(5400)
    expect(parseDurationText('1:30')).toBe(5400)
    expect(parseDurationText('45')).toBe(2700)
    expect(parseDurationText('1 1/2 hours')).toBe(5400)
    expect(parseDurationText('')).toBeNull()
    expect(parseDurationText(null)).toBeNull()
  })
  it('parses yields', () => {
    expect(parseYield('4')).toMatchObject({ servings: 4 })
    expect(parseYield(['4', '4 servings'])).toMatchObject({ servings: 4, label: 'servings' })
    expect(parseYield('Serves 4-6')).toMatchObject({ servings: 4, servingsMax: 6 })
    expect(parseYield('Makes 12 cookies')).toMatchObject({ servings: 12, label: 'cookies' })
    expect(parseYield(6)).toMatchObject({ servings: 6 })
    expect(parseYield('')).toMatchObject({ servings: null })
    expect(parseYield('a few')).toMatchObject({ servings: null })
    expect(parseYield('9999')).toMatchObject({ servings: null })
  })
  it('repairs loose JSON', () => {
    expect(parseLooseJson('{"a": [1,2,],}')).toEqual({ a: [1, 2] })
    expect(parseLooseJson('<!-- {"a":1} -->')).toEqual({ a: 1 })
    expect(parseLooseJson('{"a":"x\ny"}')).toEqual({ a: 'x\ny' })
    expect(() => parseLooseJson('nope')).toThrow()
  })
})

describe('steps', () => {
  it('splits numbered single-line instructions', () => {
    expect(splitInstructionText('1. Chop the onion. 2. Fry it. 3. Eat.')).toEqual(['Chop the onion.', 'Fry it.', 'Eat.'])
  })
  it('splits lines and strips numbering and bullets', () => {
    expect(splitInstructionText('Step 1: Mix\n- Bake\n3) Cool')).toEqual(['Mix', 'Bake', 'Cool'])
  })
  it('chunks one very long paragraph', () => {
    const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} goes right here.`).join(' ')
    const out = splitInstructionText(long)
    expect(out.length).toBeGreaterThan(2)
    expect(out.every((s) => s.length <= 340)).toBe(true)
  })
  it('detects timers and skips storage times', () => {
    expect(detectTimers('Simmer for 10 minutes, then rest 5 min.').map((t) => [t.label, t.seconds])).toEqual([['simmer', 600], ['rest', 300]])
    expect(detectTimers('Bake 25-30 minutes.')[0]).toMatchObject({ label: 'bake', seconds: 1500, secondsMax: 1800 })
    expect(detectTimers('Cook for 1 1/2 hours.')[0].seconds).toBe(5400)
    expect(detectTimers('Leave for an hour.')[0].seconds).toBe(3600)
    expect(detectTimers('Keeps for up to 3 hours at room temperature.')).toEqual([])
    expect(detectTimers('Stir well.')).toEqual([])
    // caption wording: a filler word between the number and the unit
    expect(detectTimers('Boil the gnocchi, then cook 5 more min.').map((t) => [t.label, t.seconds])).toEqual([['cook', 300]])
    expect(detectTimers('Cook another 10 minutes.')[0].seconds).toBe(600)
    expect(detectTimers('Rest a further 2 min.')[0].seconds).toBe(120)
    expect(detectTimers('Simmer 5 extra minutes.')[0].seconds).toBe(300)
    expect(detectTimers('Blanch for 30 seconds.')[0].seconds).toBe(30)
  })
})
