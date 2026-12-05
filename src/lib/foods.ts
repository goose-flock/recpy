// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Food table: one source for aisle grouping, unit bridging (volume or count to grams)
 * and the rough macro estimate that goes to Nibbl.
 *
 * Values are approximate per-100 g figures for the raw or as-bought food (USDA / CoFID
 * ballpark, rounded). They are good enough for a labelled estimate, not for a diet
 * plan: every consumer must carry the uncertainty field (see docs/flock-events.md).
 *
 * Aisle ids are Pantri's category ids so a Pantri list can adopt them unchanged.
 */
import { normalizeItemKey } from './item'

export type Aisle =
  | 'Produce' | 'Dairy & Eggs' | 'Meat & Seafood' | 'Pantry' | 'Frozen' | 'Bakery' | 'Beverages' | 'Snacks' | 'Other'

export const AISLE_ORDER: Aisle[] = [
  'Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery', 'Frozen', 'Beverages', 'Snacks', 'Pantry', 'Other',
]

export interface FoodMacros {
  kcal: number
  proteinG: number
  carbG: number
  fatG: number
}

export interface Food {
  key: string
  aisle: Aisle
  /** Finer grouping inside the aisle, for stores that split it (spices, oils, canned). */
  shelf?: string
  per100g?: FoodMacros
  /** grams per ml */
  density?: number
  /** grams per natural unit: piece, clove, stalk, slice, stick, head, bunch, sprig, fillet... */
  pieces?: Record<string, number>
  /** Assumed to be in every kitchen (salt, water, oil for the pan). */
  staple?: boolean
}

// key | aisle | shelf | kcal,protein,carb,fat | density g/ml | pieces (unit:grams;...) | flags
const RAW = `
onion|P||40,1.1,9.3,0.1||piece:150;head:150
red onion|P||40,1.1,9.3,0.1||piece:150
garlic|P||149,6.4,33,0.5|0.6|clove:3;head:40;piece:3
shallot|P||72,2.5,17,0.1||piece:40
scallion|P||32,1.8,7.3,0.2||piece:15;stalk:15;bunch:100
leek|P||61,1.5,14,0.3||piece:150;stalk:150
potato|P||77,2,17,0.1||piece:170
sweet potato|P||86,1.6,20,0.1||piece:200
carrot|P||41,0.9,9.6,0.2||piece:60
celery|P||16,0.7,3,0.2||stalk:40;piece:40;head:400
tomato|P||18,0.9,3.9,0.2||piece:120
cherry tomato|P||18,0.9,3.9,0.2||piece:17
cucumber|P||15,0.7,3.6,0.1||piece:300
bell pepper|P||31,1,6,0.3||piece:150
chili pepper|P||40,1.9,8.8,0.4||piece:15
zucchini|P||17,1.2,3.1,0.3||piece:200
eggplant|P||25,1,6,0.2||piece:450
broccoli|P||34,2.8,7,0.4||head:350;piece:350
cauliflower|P||25,1.9,5,0.3||head:600;piece:600
cabbage|P||25,1.3,5.8,0.1||head:900;piece:900
lettuce|P||15,1.4,2.9,0.2||head:300;piece:300
spinach|P||23,2.9,3.6,0.4||bunch:250
kale|P||35,2.9,4.4,1.5||bunch:200
arugula|P||25,2.6,3.7,0.7||
mushroom|P||22,3.1,3.3,0.3||piece:18
green bean|P||31,1.8,7,0.2||
asparagus|P||20,2.2,3.9,0.1||bunch:340
beetroot|P||43,1.6,10,0.2||piece:100
radish|P||16,0.7,3.4,0.1||piece:8
corn|P||86,3.3,19,1.4||piece:250
pumpkin|P||26,1,6.5,0.1||
butternut squash|P||45,1,12,0.1||piece:900
lemon|P||29,1.1,9.3,0.3||piece:85
lime|P||30,0.7,10.5,0.2||piece:65
orange|P||47,0.9,12,0.1||piece:150
apple|P||52,0.3,14,0.2||piece:180
pear|P||57,0.4,15,0.1||piece:180
banana|P||89,1.1,23,0.3||piece:120
avocado|P||160,2,9,15||piece:200
strawberry|P||32,0.7,7.7,0.3||
blueberry|P||57,0.7,14,0.3||
raspberry|P||52,1.2,12,0.7||
grape|P||69,0.7,18,0.2||
ginger|P||80,1.8,18,0.8||piece:30
cilantro|P|herbs|23,2.1,3.7,0.5||bunch:30;sprig:1
parsley|P|herbs|36,3,6.3,0.8||bunch:60;sprig:1
basil|P|herbs|23,3.2,2.7,0.6||bunch:30;leaf:0.5
mint|P|herbs|44,3.3,8,0.7||bunch:30;sprig:1
dill|P|herbs|43,3.5,7,1.1||bunch:30
thyme|P|herbs|101,5.6,24,1.7||sprig:1;bunch:25
rosemary|P|herbs|131,3.3,21,5.9||sprig:2;bunch:25
sage|P|herbs|315,10.6,61,12.8||leaf:0.3
egg|D||143,12.6,0.7,9.5|1.03|piece:50
egg white|D||52,11,0.7,0.2|1.03|piece:33
egg yolk|D||322,16,3.6,27|1.03|piece:17
milk|D||61,3.2,4.8,3.3|1.03|
butter|D||717,0.9,0.1,81|0.911|stick:113;knob:15
cream|D||340,2.1,2.8,36|1|
heavy cream|D||340,2.1,2.8,36|1|
sour cream|D||198,2.4,4.6,19|1|
yogurt|D||61,3.5,4.7,3.3|1.03|
greek yogurt|D||97,9,3.6,5|1.05|
cheddar|D||403,25,1.3,33|0.47|slice:20
mozzarella|D||280,28,3.1,17|0.45|piece:125
parmesan|D||431,38,4.1,29|0.42|
feta|D||264,14,4,21|0.6|
cream cheese|D||342,6,5.5,34|1|
ricotta|D||174,11,3,13|1.03|
mascarpone|D||429,4.8,4.8,44|1|
cottage cheese|D||98,11,3.4,4.3|1.03|
chicken breast|M||165,31,0,3.6||piece:174;fillet:174
chicken thigh|M||209,26,0,11||piece:110
chicken|M||190,27,0,8||piece:1500
ground beef|M||254,17,0,20|0.95|
beef|M||250,26,0,15||
steak|M||271,25,0,19||piece:250
pork|M||242,27,0,14||
pork chop|M||231,25,0,14||piece:180
bacon|M||541,37,1.4,42||slice:8;rasher:8;piece:8
sausage|M||301,12,2,27||piece:75
ham|M||145,21,1.5,5.5||slice:30
chorizo|M||455,24,1.9,38||piece:60
ground turkey|M||148,19,0,7.7||
lamb|M||282,25,0,20||
salmon|M||208,20,0,13||fillet:150;piece:150
white fish|M||90,20,0,1||fillet:150
shrimp|M||99,24,0.2,0.3||
tuna|PA|canned|116,26,0,1|||
flour|PA|baking|364,10,76,1|0.53|
whole wheat flour|PA|baking|340,13,72,2.5|0.55|
sugar|PA|baking|387,0,100,0|0.85|
brown sugar|PA|baking|380,0,98,0|0.93|
powdered sugar|PA|baking|389,0,100,0|0.5|
baking powder|PA|baking|53,0,28,0|0.9|
baking soda|PA|baking|0,0,0,0|1.1|
yeast|PA|baking|325,40,41,7.6|0.6|
cornstarch|PA|baking|381,0.3,91,0.1|0.54|
cocoa powder|PA|baking|228,20,58,14|0.39|
vanilla extract|PA|baking|288,0.1,12.7,0.1|0.88|
chocolate chip|S||500,5,62,28|0.72|
dark chocolate|S||546,5,60,31|0.64|
salt|PA|spices|0,0,0,0|1.2|
pepper|PA|spices|251,10,64,3.3|0.45|
paprika|PA|spices|282,14,54,13|0.46|
cumin|PA|spices|375,18,44,22|0.45|
cinnamon|PA|spices|247,4,81,1.2|0.55|
oregano|PA|spices|265,9,69,4.3|0.2|
turmeric|PA|spices|312,10,67,3.3|0.6|
chili flake|PA|spices|282,14,54,13|0.4|
curry powder|PA|spices|325,14,58,14|0.5|
nutmeg|PA|spices|525,5.8,49,36|0.5|
olive oil|PA|oils|884,0,0,100|0.91||staple
vegetable oil|PA|oils|884,0,0,100|0.92||staple
sesame oil|PA|oils|884,0,0,100|0.92|
coconut oil|PA|oils|862,0,0,100|0.92|
vinegar|PA|oils|18,0,0.04,0|1.01|
balsamic vinegar|PA|oils|88,0.5,17,0|1.1|
soy sauce|PA|sauces|53,8,4.9,0.6|1.1|
fish sauce|PA|sauces|35,5,3.6,0|1.2|
worcestershire sauce|PA|sauces|78,0,19,0|1.1|
hot sauce|PA|sauces|11,0.5,2,0.1|1|
mustard|PA|sauces|66,4,6,4|1.05|
mayonnaise|PA|sauces|680,1,0.6,75|0.95|
ketchup|PA|sauces|101,1,27,0.1|1.15|
tomato paste|PA|canned|82,4.3,19,0.5|1.1|
tomato sauce|PA|canned|29,1.3,6.6,0.2|1.03|
canned tomato|PA|canned|21,1,4.3,0.1|1.03|
coconut milk|PA|canned|197,2,3,21|0.98|
chickpea|PA|canned|139,7,23,2.6|0.7|
black bean|PA|canned|132,8.9,24,0.5|0.7|
kidney bean|PA|canned|127,8.7,23,0.5|0.7|
lentil|PA|dry|353,25,60,1|0.85|
rice|PA|dry|365,7.1,80,0.7|0.78|
pasta|PA|dry|371,13,75,1.5|0.4|
spaghetti|PA|dry|371,13,75,1.5||
pappardelle|PA|dry|371,13,75,1.5||
tagliatelle|PA|dry|371,13,75,1.5||
fettuccine|PA|dry|371,13,75,1.5||
linguine|PA|dry|371,13,75,1.5||
penne|PA|dry|371,13,75,1.5||
fusilli|PA|dry|371,13,75,1.5||
rigatoni|PA|dry|371,13,75,1.5||
macaroni|PA|dry|371,13,75,1.5||
lasagne sheet|PA|dry|371,13,75,1.5||
noodle|PA|dry|371,13,75,1.5||
oat|PA|dry|389,17,66,7|0.38|
couscous|PA|dry|376,13,77,0.6|0.7|
quinoa|PA|dry|368,14,64,6|0.72|
bread crumb|PA|baking|395,13,72,5|0.45|
honey|PA|sweet|304,0.3,82,0|1.42|
maple syrup|PA|sweet|260,0,67,0|1.33|
almond butter|PA|spreads|614,21,19,56|1.05|
peanut butter|PA|spreads|588,25,20,50|1.08|
tahini|PA|spreads|595,17,21,54|1|
miso paste|PA|sauces|199,12,26,6|1.1|
almond|PA|nuts|579,21,22,50|0.6|
walnut|PA|nuts|654,15,14,65|0.47|
peanut|PA|nuts|567,26,16,49|0.6|
sesame seed|PA|nuts|573,18,23,50|0.64|
raisin|PA|dried fruit|299,3.1,79,0.5|0.65|
chicken stock|PA|canned|5,0.8,0.3,0.2|1|
vegetable stock|PA|canned|6,0.2,1.2,0.1|1|
beef stock|PA|canned|7,1,0.5,0.2|1|
bread|B||265,9,49,3.2||slice:30;piece:600
tortilla|B||312,8,51,8||piece:45
burger bun|B||270,9,50,4||piece:60
pita|B||275,9,56,1.2||piece:60
naan|B||290,9,50,5||piece:90
water|BV||0,0,0,0|1|staple
white wine|BV|alcohol|82,0.1,2.6,0|0.99|
red wine|BV|alcohol|85,0.1,2.6,0|0.99|
beer|BV|alcohol|43,0.5,3.6,0|1|
coffee|BV||1,0.1,0,0|1|
orange juice|BV||45,0.7,10.4,0.2|1.04|
frozen pea|F||81,5.4,14,0.4||
ice cream|F||207,3.5,24,11|0.55|
`

const AISLE_CODE: Record<string, Aisle> = {
  P: 'Produce', D: 'Dairy & Eggs', M: 'Meat & Seafood', PA: 'Pantry', F: 'Frozen', B: 'Bakery', BV: 'Beverages', S: 'Snacks',
}

function parseFoods(): Food[] {
  const out: Food[] = []
  for (const line of RAW.split('\n')) {
    if (!line.trim()) continue
    const [key, aisleCode, shelf, macros, density, pieces, flags] = line.split('|')
    const f: Food = { key, aisle: AISLE_CODE[aisleCode] ?? 'Other' }
    if (shelf) f.shelf = shelf
    if (macros) {
      const [kcal, proteinG, carbG, fatG] = macros.split(',').map(Number)
      f.per100g = { kcal, proteinG, carbG, fatG }
    }
    if (density) f.density = Number(density)
    if (pieces) f.pieces = Object.fromEntries(pieces.split(';').map((p) => { const [u, g] = p.split(':'); return [u, Number(g)] }))
    if (flags?.includes('staple')) f.staple = true
    out.push(f)
  }
  return out
}

export const FOODS: Food[] = parseFoods()
const BY_KEY = new Map(FOODS.map((f) => [f.key, f]))

/** Keyword fallbacks when the item is not in the table: first match wins. Order matters. */
const KEYWORD_AISLES: Array<[RegExp, Aisle, string?]> = [
  [/\bfrozen\b|\bice cream\b/, 'Frozen'],
  [/\b(wine|beer|vodka|rum|whisk(e)?y|brandy|sake|mirin|liqueur|cider)\b/, 'Beverages', 'alcohol'],
  [/\b(juice|soda|cola|tea|coffee|water|lemonade|tonic)\b/, 'Beverages'],
  [/\b(chip|crisp|cracker|popcorn|pretzel|candy|chocolate|cookie|biscuit)s?\b/, 'Snacks'],
  [/\b(bread|bun|roll|baguette|tortilla|wrap|pita|naan|bagel|croissant|brioche|focaccia|ciabatta)s?\b/, 'Bakery'],
  [/\b(milk|cheese|yogh?urt|cream|butter|egg|kefir|ghee|curd|paneer|halloumi|brie|gouda|gruy[eè]re|pecorino|margarine)s?\b/, 'Dairy & Eggs'],
  [/\b(chicken|beef|pork|lamb|turkey|duck|veal|mince|steak|bacon|sausage|ham|salmon|cod|tuna|shrimp|prawn|fish|fillet|anchov(y|ies)|crab|lobster|mussel|squid|scallop|salami|prosciutto)s?\b/, 'Meat & Seafood'],
  [/\b(oil|vinegar)\b/, 'Pantry', 'oils'],
  [/\b(sauce|ketchup|mustard|mayo|paste|relish|salsa|chutney|dressing|marinade|syrup|jam|jelly)\b/, 'Pantry', 'sauces'],
  [/\b(spice|powder|seasoning|salt|pepper|cumin|paprika|cinnamon|oregano|turmeric|cardamom|clove|nutmeg|saffron|masala|cayenne|flakes?)\b/, 'Pantry', 'spices'],
  [/\b(flour|sugar|baking|yeast|cornstarch|starch|vanilla|cocoa|gelatin|sprinkles)\b/, 'Pantry', 'baking'],
  [/\b(rice|pasta|noodle|spaghetti|penne|macaroni|lasagn[ae]|couscous|quinoa|oats?|lentils?|beans?|chickpeas?|barley|bulgur|polenta|cereal|granola)s?\b/, 'Pantry', 'dry'],
  [/\b(can(ned)?|tinned|stock|broth|bouillon)\b/, 'Pantry', 'canned'],
  [/\b(nuts?|almonds?|walnuts?|cashews?|pecans?|pistachios?|peanuts?|seeds?|raisins?|dates?|prunes?|apricots?)\b/, 'Pantry', 'nuts'],
  [/\b(lettuce|spinach|kale|cabbage|herb|basil|parsley|cilantro|coriander|mint|dill|chives|thyme|rosemary|sage|tarragon|fruit|vegetable|berry|berries|melon|mango|pineapple|peach|plum|cherry|squash|turnip|parsnip|fennel|pak choi|bok choy|tomato|onion|pepper|chili|chilli|potato|carrot|mushroom|garlic|ginger|lemon|lime|apple|pear|orange|banana|avocado|zucchini|courgette|cucumber|celery|leek|shallot|broccoli|cauliflower|pea|corn|beet|radish|asparagus|artichoke|olive)s?\b/, 'Produce'],
]

const PRESERVED_RE = /\b(canned|tinned|jarred|bottled|pickled|(?:can|tin|jar) of)\b/i
const DRIED_RE = /\b(dried|dehydrated|ground|powdered)\b/i
const GROUND_MEAT_RE = /\b(ground|minced)\s+(beef|pork|lamb|turkey|chicken|veal|meat|bison|venison|sausages?|steak)\b/i
const SPICY_RE = /\b(cumin|coriander|cilantro|basil|oregano|thyme|rosemary|sage|parsley|dill|mint|tarragon|chives|marjoram|paprika|cinnamon|ginger|garlic|onion|chil+i|chile|pepper|turmeric|nutmeg|cloves?|cardamom|mustard|fennel|cayenne|saffron|herbs?|spices?|masala|allspice|bay)\b/i

export interface AisleInfo {
  aisle: Aisle
  shelf?: string
  /** How we decided: exact table entry, a partial match, a keyword, or nothing. */
  match: 'table' | 'partial' | 'keyword' | 'none'
}

type FoodHow = 'exact' | 'trailing' | 'leading' | 'contained'

function findFoodHow(itemKey: string): { food: Food; how: FoodHow } | undefined {
  const exact = BY_KEY.get(itemKey)
  if (exact) return { food: exact, how: 'exact' }
  const words = itemKey.split(' ')
  // "chopped fresh olive oil" -> every trailing sub-phrase, longest first: the head noun decides
  for (let i = 1; i < words.length; i++) {
    const f = BY_KEY.get(words.slice(i).join(' '))
    if (f) return { food: f, how: 'trailing' }
  }
  for (let n = words.length - 1; n >= 1; n--) {
    const f = BY_KEY.get(words.slice(0, n).join(' '))
    if (f) return { food: f, how: 'leading' }
  }
  let best: Food | undefined
  for (const f of FOODS) {
    if ((` ${itemKey} `).includes(` ${f.key} `) && (!best || f.key.length > best.key.length)) best = f
  }
  return best ? { food: best, how: 'contained' } : undefined
}

/** Look a food up by its normalised item key. */
export const findFood = (itemKey: string): Food | undefined => findFoodHow(itemKey)?.food

/**
 * Which aisle an item belongs to. Pass the display name (not the key): the word
 * "frozen" is dropped from keys but decides the aisle.
 */
export function aisleFor(name: string, overrides?: Record<string, { aisle: Aisle; shelf?: string }>): AisleInfo {
  const key = normalizeItemKey(name)
  const o = overrides?.[key]
  if (o) return { aisle: o.aisle, shelf: o.shelf, match: 'table' }
  if (/\bfrozen\b/i.test(name)) return { aisle: 'Frozen', match: 'keyword' }
  // canned, jarred and dried goods live in the cupboard, whatever they are made of ("canned cherry tomatoes" are not produce)
  if (PRESERVED_RE.test(name)) return { aisle: 'Pantry', shelf: 'canned', match: 'keyword' }
  if (DRIED_RE.test(name) && !GROUND_MEAT_RE.test(name)) return { aisle: 'Pantry', shelf: SPICY_RE.test(name) ? 'spices' : 'dry', match: 'keyword' }
  const hit = findFoodHow(key)
  if (hit && (hit.how === 'exact')) return { aisle: hit.food.aisle, shelf: hit.food.shelf, match: 'table' }
  if (hit && hit.how === 'trailing') return { aisle: hit.food.aisle, shelf: hit.food.shelf, match: 'partial' }
  const kw = KEYWORD_AISLES.find(([re]) => re.test(key))
  if (kw) return { aisle: kw[1], shelf: kw[2], match: 'keyword' }
  if (hit) return { aisle: hit.food.aisle, shelf: hit.food.shelf, match: 'partial' }
  return { aisle: 'Other', match: 'none' }
}

export const isStaple = (name: string): boolean => {
  const key = normalizeItemKey(name)
  return findFood(key)?.staple === true || key === 'salt' || key === 'water' || key === 'pepper' || key === 'ice'
}
