// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { isIngredientHeading, parseIngredientBlock, parseIngredientLine, parseIngredientLines } from '../ingredient-line'

// [input, quantity, max, unit, item, prep]
type Row = [string, number | null, number | null, string | null, string, (string | null)?]

const TABLE: Row[] = [
  // --- plain counts
  ['3 eggs', 3, null, null, 'eggs'],
  ['1 onion', 1, null, null, 'onion'],
  ['2 large eggs, beaten', 2, null, null, 'large eggs', 'beaten'],
  ['one egg', 1, null, null, 'egg'],
  ['two ripe bananas', 2, null, null, 'ripe bananas'],
  ['a dozen eggs', 12, null, null, 'eggs'],
  ['1 dozen eggs', 12, null, null, 'eggs'],
  ['half a lemon', 0.5, null, null, 'lemon'],
  ['half an onion, diced', 0.5, null, null, 'onion', 'diced'],
  ['1 whole chicken', 1, null, null, 'chicken'],
  ['4 chicken thighs', 4, null, null, 'chicken thighs'],
  ['an apple', 1, null, null, 'apple'],
  ['a large onion', 1, null, null, 'large onion'],
  ['3 medium potatoes, peeled and cubed', 3, null, null, 'medium potatoes', 'peeled and cubed'],
  ['2 small carrots', 2, null, null, 'small carrots'],
  // --- US volumes
  ['1 cup sugar', 1, null, 'cup', 'sugar'],
  ['1 1/2 cups all-purpose flour', 1.5, null, 'cup', 'all-purpose flour'],
  ['1 1/2 cups all-purpose flour, sifted', 1.5, null, 'cup', 'all-purpose flour', 'sifted'],
  ['3/4 cup milk', 0.75, null, 'cup', 'milk'],
  ['¾ cup milk', 0.75, null, 'cup', 'milk'],
  ['½ cup butter, softened', 0.5, null, 'cup', 'butter', 'softened'],
  ['1½ cups water', 1.5, null, 'cup', 'water'],
  ['2 ⅓ cups flour', 2 + 1 / 3, null, 'cup', 'flour'],
  ['1-1/2 cups flour', 1.5, null, 'cup', 'flour'],
  ['1 tablespoon olive oil', 1, null, 'tbsp', 'olive oil'],
  ['2 Tbsp. olive oil', 2, null, 'tbsp', 'olive oil'],
  ['2 tbsp butter', 2, null, 'tbsp', 'butter'],
  ['1 T sugar', 1, null, 'tbsp', 'sugar'],
  ['1 t vanilla', 1, null, 'tsp', 'vanilla'],
  ['1 tsp. salt', 1, null, 'tsp', 'salt'],
  ['1/2 teaspoon baking soda', 0.5, null, 'tsp', 'baking soda'],
  ['1/4 tsp ground cinnamon', 0.25, null, 'tsp', 'ground cinnamon'],
  ['2 c. flour', 2, null, 'cup', 'flour'],
  ['1 C milk', 1, null, 'cup', 'milk'],
  ['8 fl oz chicken broth', 8, null, 'floz', 'chicken broth'],
  ['8 fluid ounces water', 8, null, 'floz', 'water'],
  ['1 pint cherry tomatoes', 1, null, 'pint', 'cherry tomatoes'],
  ['2 quarts water', 2, null, 'quart', 'water'],
  ['1 gallon milk', 1, null, 'gallon', 'milk'],
  ['0.5 cup oil', 0.5, null, 'cup', 'oil'],
  ['.5 cup oil', 0.5, null, 'cup', 'oil'],
  ['1 cup of rice', 1, null, 'cup', 'rice'],
  ['2 cups chopped onion', 2, null, 'cup', 'onion', 'chopped'],
  ['1 cup onions, finely chopped', 1, null, 'cup', 'onions', 'finely chopped'],
  ['1 cup finely chopped walnuts', 1, null, 'cup', 'walnuts', 'finely chopped'],
  ['2 cups freshly grated Parmesan', 2, null, 'cup', 'Parmesan', 'freshly grated'],
  // --- US weights
  ['1 lb ground beef', 1, null, 'lb', 'ground beef'],
  ['1 lb. chicken breasts, cut into cubes', 1, null, 'lb', 'chicken breasts', 'cut into cubes'],
  ['2 pounds potatoes', 2, null, 'lb', 'potatoes'],
  ['8 oz cream cheese, softened', 8, null, 'oz', 'cream cheese', 'softened'],
  ['16 ounces spaghetti', 16, null, 'oz', 'spaghetti'],
  ['1.5 lbs salmon fillet', 1.5, null, 'lb', 'salmon fillet'],
  ['12 oz. dark chocolate', 12, null, 'oz', 'dark chocolate'],
  // --- metric
  ['200g butter', 200, null, 'g', 'butter'],
  ['200 g butter', 200, null, 'g', 'butter'],
  ['200 grams plain flour', 200, null, 'g', 'plain flour'],
  ['1.5kg potatoes', 1.5, null, 'kg', 'potatoes'],
  ['1 kg beef mince', 1, null, 'kg', 'beef mince'],
  ['500 ml milk', 500, null, 'ml', 'milk'],
  ['500ml milk', 500, null, 'ml', 'milk'],
  ['250 millilitres double cream', 250, null, 'ml', 'double cream'],
  ['1 litre stock', 1, null, 'l', 'stock'],
  ['1 L chicken stock', 1, null, 'l', 'chicken stock'],
  ['2 dl cream', 2, null, 'dl', 'cream'],
  ['1,5 dl cream', 1.5, null, 'dl', 'cream'],
  ['1,5 kg potatoes', 1.5, null, 'kg', 'potatoes'],
  ['1,000 g flour', 1000, null, 'g', 'flour'],
  ['50 cl wine', 50, null, 'cl', 'wine'],
  ['100 mg saffron', 100, null, 'mg', 'saffron'],
  ['75g/3oz caster sugar', 75, null, 'g', 'caster sugar'],
  ['100g/3½oz dark chocolate', 100, null, 'g', 'dark chocolate'],
  ['3 cm piece fresh ginger', 3, null, 'cm', 'piece fresh ginger'],
  // --- ranges
  ['1-2 tbsp olive oil', 1, 2, 'tbsp', 'olive oil'],
  ['1 to 2 tablespoons honey', 1, 2, 'tbsp', 'honey'],
  ['2–3 cloves garlic', 2, 3, 'clove', 'garlic'],
  ['2 - 3 cloves garlic, minced', 2, 3, 'clove', 'garlic', 'minced'],
  ['1/2 - 3/4 tsp salt', 0.5, 0.75, 'tsp', 'salt'],
  ['1 or 2 eggs', 1, 2, null, 'eggs'],
  ['3-4 sprigs thyme', 3, 4, 'sprig', 'thyme'],
  ['4-6 servings of pasta', 4, 6, null, 'servings of pasta'],
  ['two to three tomatoes', 2, 3, null, 'tomatoes'],
  ['200-250 g flour', 200, 250, 'g', 'flour'],
  // --- count-like units
  ['2 cloves garlic, minced', 2, null, 'clove', 'garlic', 'minced'],
  ['4 cloves of garlic', 4, null, 'clove', 'garlic'],
  ['1 clove garlic', 1, null, 'clove', 'garlic'],
  ['1 stick butter', 1, null, 'stick', 'butter'],
  ['2 sticks unsalted butter, softened', 2, null, 'stick', 'unsalted butter', 'softened'],
  ['1 bunch cilantro', 1, null, 'bunch', 'cilantro'],
  ['1 bunch fresh parsley, chopped', 1, null, 'bunch', 'fresh parsley', 'chopped'],
  ['2 stalks celery, diced', 2, null, 'stalk', 'celery', 'diced'],
  ['1 head broccoli', 1, null, 'head', 'broccoli'],
  ['1 head of garlic', 1, null, 'head', 'garlic'],
  ['6 slices bacon', 6, null, 'slice', 'bacon'],
  ['2 slices bread', 2, null, 'slice', 'bread'],
  ['1 sprig rosemary', 1, null, 'sprig', 'rosemary'],
  ['2 sheets nori', 2, null, 'sheet', 'nori'],
  ['4 salmon fillets', 4, null, 'fillet', 'salmon'],
  ['2 fillets salmon', 2, null, 'fillet', 'salmon'],
  ['1 bulb fennel', 1, null, 'bulb', 'fennel'],
  ['1 ball burrata', 1, null, 'ball', 'burrata'],
  ['2 balls of mozzarella', 2, null, 'ball', 'mozzarella'],
  ['1 tin chickpeas', 1, null, 'can', 'chickpeas'],
  ['1 piece ginger', 1, null, null, 'ginger'],
  ['2 pieces of bread', 2, null, null, 'bread'],
  ['1 leaf bay', 1, null, 'leaf', 'bay'],
  ['2 bay leaves', 2, null, null, 'bay leaves'],
  ['3 garlic cloves, crushed', 3, null, 'clove', 'garlic', 'crushed'],
  ['2 celery sticks, finely chopped', 2, null, 'stick', 'celery', 'finely chopped'],
  ['4 thyme sprigs', 4, null, 'sprig', 'thyme'],
  // --- pinches without numbers
  ['a pinch of salt', 1, null, 'pinch', 'salt'],
  ['pinch of salt', 1, null, 'pinch', 'salt'],
  ['a handful of basil leaves', 1, null, 'handful', 'basil leaves'],
  ['handful fresh mint', 1, null, 'handful', 'fresh mint'],
  ['a dash of hot sauce', 1, null, 'dash', 'hot sauce'],
  ['a splash of milk', 1, null, 'dash', 'milk'],
  ['1 pinch cayenne', 1, null, 'pinch', 'cayenne'],
  ['a knob of butter', 1, null, 'knob', 'butter'],
  // --- containers and package sizes
  ['1 can chickpeas', 1, null, 'can', 'chickpeas'],
  ['1 can (15 oz) chickpeas, drained and rinsed', 1, null, 'can', 'chickpeas', 'drained and rinsed'],
  ['2 (14 oz) cans diced tomatoes', 2, null, 'can', 'tomatoes', 'diced'],
  ['1 (14.5 ounce) can diced tomatoes, undrained', 1, null, 'can', 'tomatoes', 'diced, undrained'],
  ['2 x 400g tins chopped tomatoes', 2, null, 'can', 'tomatoes', 'chopped'],
  ['1 jar (24 oz) marinara sauce', 1, null, 'jar', 'marinara sauce'],
  ['1 package (8 oz) cream cheese', 1, null, 'pkg', 'cream cheese'],
  ['1 pkg yeast', 1, null, 'pkg', 'yeast'],
  ['1 bag frozen peas', 1, null, 'bag', 'frozen peas'],
  ['1 bottle red wine', 1, null, 'bottle', 'red wine'],
  ['400g can chickpeas', 400, null, 'g', 'chickpeas'],
  // --- alternate measures
  ['1 tablespoon (15 ml) olive oil', 1, null, 'tbsp', 'olive oil'],
  ['1 cup (240 ml) milk', 1, null, 'cup', 'milk'],
  ['1 cup / 240 ml milk', 1, null, 'cup', 'milk'],
  ['1/2 cup (113 g) butter', 0.5, null, 'cup', 'butter'],
  ['1 onion (about 150 g), diced', 1, null, null, 'onion', 'diced'],
  ['1 chicken breast (about 200 g)', 1, null, null, 'chicken breast'],
  // --- prep and notes
  ['2 tbsp fresh lemon juice', 2, null, 'tbsp', 'fresh lemon juice'],
  ['salt to taste', null, null, null, 'salt'],
  ['Salt and pepper, to taste', null, null, null, 'Salt and pepper'],
  ['freshly ground black pepper', null, null, null, 'freshly ground black pepper'],
  ['olive oil, for frying', null, null, null, 'olive oil'],
  ['1 tbsp olive oil, plus more for serving', 1, null, 'tbsp', 'olive oil'],
  ['fresh parsley, for garnish', null, null, null, 'fresh parsley'],
  ['2 tbsp butter, divided', 2, null, 'tbsp', 'butter'],
  ['1 onion, finely chopped', 1, null, null, 'onion', 'finely chopped'],
  ['finely chopped onion', null, null, null, 'onion', 'finely chopped'],
  ['2 tbsp roughly chopped fresh coriander', 2, null, 'tbsp', 'fresh coriander', 'roughly chopped'],
  ['1 cup cooked rice', 1, null, 'cup', 'cooked rice'],
  ['3 tablespoons melted butter', 3, null, 'tbsp', 'butter', 'melted'],
  ['1 cup shredded cheddar cheese', 1, null, 'cup', 'cheddar cheese', 'shredded'],
  ['2 cups packed brown sugar', 2, null, 'cup', 'brown sugar', 'packed'],
  ['1 lemon, zested and juiced', 1, null, null, 'lemon', 'zested and juiced'],
  ['zest of 1 lemon', 1, null, null, 'lemon', 'zest only'],
  ['juice of 2 limes', 2, null, null, 'limes', 'juice only'],
  ['the juice of half a lemon', 0.5, null, null, 'lemon', 'juice only'],
  // --- decorations
  ['• 2 cups flour', 2, null, 'cup', 'flour'],
  ['- 1 tsp salt', 1, null, 'tsp', 'salt'],
  ['* 3 eggs', 3, null, null, 'eggs'],
  ['▢ 1 cup sugar', 1, null, 'cup', 'sugar'],
  ['  1   cup   sugar  ', 1, null, 'cup', 'sugar'],
  ['1&nbsp;cup sugar', 1, null, 'cup', 'sugar'],
  ['1 cup sugar &amp; spice', 1, null, 'cup', 'sugar & spice'],
  ['2&frac12; cups flour', 2.5, null, 'cup', 'flour'],
  // --- awkward
  ['Oil', null, null, null, 'Oil'],
  ['chicken breast', null, null, null, 'chicken breast'],
  ['a 14-ounce can of coconut milk', 1, null, 'can', 'coconut milk'],
  ['2 tablespoons sesame oil, toasted', 2, null, 'tbsp', 'sesame oil', 'toasted'],
  ['3 green onions, sliced', 3, null, null, 'green onions', 'sliced'],
  ['6 oz (170 g) cheddar', 6, null, 'oz', 'cheddar'],
  // --- second pass (from real recipe sites)
  ['Pinch of saffron threads', 1, null, 'pinch', 'saffron threads'],
  ['1 (1-inch) piece ginger, peeled', 1, null, null, 'ginger', 'peeled'],
  ['1/2 lb. sliced bacon, chopped', 0.5, null, 'lb', 'bacon', 'sliced, chopped'],
  ['1 large red onion, thinly sliced', 1, null, null, 'large red onion', 'thinly sliced'],
  ['1 (8-ounce) package cream cheese', 1, null, 'pkg', 'cream cheese'],
  ['4 boneless, skinless chicken breasts', 4, null, null, 'boneless skinless chicken breasts'],
  ['2 cups low-sodium chicken broth', 2, null, 'cup', 'low-sodium chicken broth'],
  ['1 pound (450g) pasta', 1, null, 'lb', 'pasta'],
  ['3 ripe avocados, halved and pitted', 3, null, null, 'ripe avocados', 'halved and pitted'],
  ['10 oz frozen spinach, thawed', 10, null, 'oz', 'frozen spinach', 'thawed'],
  ['1 cup (2 sticks) unsalted butter', 1, null, 'cup', 'unsalted butter'],
  ['For serving: lemon wedges', null, null, null, 'lemon wedges'],
  ['4 oz. (1 stick) butter', 4, null, 'oz', 'butter'],
  ['1 handful of spinach', 1, null, 'handful', 'spinach'],
  ['2 1/4 teaspoons active dry yeast', 2.25, null, 'tsp', 'active dry yeast'],
  ['1 – 2 tablespoons oil', 1, 2, 'tbsp', 'oil'],
  ['500 g plain (all-purpose) flour', 500, null, 'g', 'plain flour'],
  ['3/4 lb green beans, trimmed', 0.75, null, 'lb', 'green beans', 'trimmed'],
  ['20 ml (4 tsp) lemon juice', 20, null, 'ml', 'lemon juice'],
  ['150g / 5oz butter, cubed', 150, null, 'g', 'butter', 'cubed'],
  ['1/4 cup packed fresh basil leaves', 0.25, null, 'cup', 'fresh basil leaves', 'packed'],
]

describe('parseIngredientLine table', () => {
  for (const [input, q, max, unit, item, prep] of TABLE) {
    it(`parses ${JSON.stringify(input)}`, () => {
      const p = parseIngredientLine(input)
      expect({ q: p.quantity, max: p.quantityMax, unit: p.unit, item: p.item, prep: prep === undefined ? p.prep : p.prep }).toEqual({
        q, max, unit, item, prep: prep === undefined ? p.prep : prep,
      })
    })
  }
  it('has a large table', () => {
    expect(TABLE.length).toBeGreaterThan(150)
  })
})

describe('parseIngredientLine details', () => {
  it('keeps the raw line', () => {
    expect(parseIngredientLine('2 cups flour').raw).toBe('2 cups flour')
  })
  it('records package size for "2 (14 oz) cans"', () => {
    const p = parseIngredientLine('2 (14 oz) cans diced tomatoes')
    expect(p.package).toEqual({ quantity: 14, unit: 'oz' })
  })
  it('records package size for "2 x 400g tins"', () => {
    const p = parseIngredientLine('2 x 400g tins chopped tomatoes')
    expect(p.package).toEqual({ quantity: 400, unit: 'g' })
  })
  it('records an alternate measure', () => {
    expect(parseIngredientLine('1 cup (240 ml) milk').alt).toEqual({ quantity: 240, unit: 'ml' })
    expect(parseIngredientLine('1 cup / 240 ml milk').alt).toEqual({ quantity: 240, unit: 'ml' })
    expect(parseIngredientLine('1 chicken breast (about 200 g)').alt).toEqual({ quantity: 200, unit: 'g' })
  })
  it('flags optional lines', () => {
    expect(parseIngredientLine('1 tbsp chopped chives (optional)').optional).toBe(true)
    expect(parseIngredientLine('Optional: 1 tsp chili flakes').optional).toBe(true)
    expect(parseIngredientLine('1 tsp chili flakes, optional').optional).toBe(true)
    expect(parseIngredientLine('1 tsp chili flakes').optional).toBe(false)
  })
  it('puts "to taste" in the note', () => {
    expect(parseIngredientLine('salt to taste').note).toBe('to taste')
    expect(parseIngredientLine('Salt and pepper, to taste').note).toBe('to taste')
  })
  it('puts the "plus" amount in the note', () => {
    expect(parseIngredientLine('1 cup plus 2 tablespoons flour')).toMatchObject({ quantity: 1, unit: 'cup', item: 'flour' })
    expect(parseIngredientLine('1 cup plus 2 tablespoons flour').note).toContain('plus 2 tablespoons')
  })
  it('normalises the item key', () => {
    expect(parseIngredientLine('3 Green Onions, sliced').itemKey).toBe('scallion')
    expect(parseIngredientLine('2 cups plain flour').itemKey).toBe('flour')
    expect(parseIngredientLine('400 g tinned chopped tomatoes').itemKey).toBe('canned tomato')
    expect(parseIngredientLine('2 (14 oz) cans diced tomatoes').itemKey).toBe('canned tomato')
    expect(parseIngredientLine('1 lb. chicken breasts, cut into cubes').itemKey).toBe('chicken breast')
    expect(parseIngredientLine('2 large eggs').itemKey).toBe('egg')
    expect(parseIngredientLine('1 cup ground beef').itemKey).toBe('ground beef')
  })
  it('has full confidence on clean lines and low on junk', () => {
    expect(parseIngredientLine('2 cups flour').confidence).toBe(1)
    expect(parseIngredientLine('').confidence).toBe(0)
    expect(parseIngredientLine('Combine everything 12 minutes before serving the dish to guests').confidence).toBeLessThan(0.8)
  })
  it('never throws', () => {
    for (const s of ['', ' ', '()', '1/0 cup x', '99999999999999999999 g', '½', '1 -', ':::', 'x'.repeat(5000), '1 cup (', '- - -']) {
      expect(() => parseIngredientLine(s)).not.toThrow()
    }
  })
  it('splits "salt and pepper"', () => {
    const l = parseIngredientLines('salt and pepper')
    expect(l.map((x) => x.itemKey)).toEqual(['salt', 'pepper'])
    expect(parseIngredientLines('Salt & freshly ground black pepper, to taste')).toHaveLength(2)
    expect(parseIngredientLines('2 cups flour')).toHaveLength(1)
  })
})

describe('headings and blocks', () => {
  it('recognises headings', () => {
    expect(isIngredientHeading('For the sauce:')).toBe(true)
    expect(isIngredientHeading('Marinade:')).toBe(true)
    expect(isIngredientHeading('For the dough')).toBe(true)
    expect(isIngredientHeading('2 cups flour')).toBe(false)
    expect(isIngredientHeading('salt')).toBe(false)
  })
  it('groups lines under headings', () => {
    const g = parseIngredientBlock(['For the dough:', '2 cups flour', '1 tsp salt', '', 'For the sauce:', '1 can tomatoes'])
    expect(g).toHaveLength(2)
    expect(g[0].heading).toBe('dough')
    expect(g[0].lines).toHaveLength(2)
    expect(g[1].lines[0].itemKey).toBe('canned tomato')
  })
  it('keeps a headless group when there is no heading', () => {
    const g = parseIngredientBlock(['1 egg', '2 cups milk'])
    expect(g).toHaveLength(1)
    expect(g[0].heading).toBeNull()
  })
})
