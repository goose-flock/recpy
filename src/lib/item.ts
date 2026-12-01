// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Item-name normalisation: the key two recipes share when they mean the same thing on a shopping list. */

const SYNONYMS: Record<string, string> = {
  'green onion': 'scallion', 'spring onion': 'scallion', 'salad onion': 'scallion',
  'coriander leaf': 'cilantro', 'fresh coriander': 'cilantro', 'coriander leaves': 'cilantro',
  'plain flour': 'flour', 'all purpose flour': 'flour', 'ap flour': 'flour', 'wheat flour': 'flour', 'white flour': 'flour',
  'self raising flour': 'self raising flour',
  'caster sugar': 'sugar', 'granulated sugar': 'sugar', 'white sugar': 'sugar', 'superfine sugar': 'sugar',
  'icing sugar': 'powdered sugar', 'confectioners sugar': 'powdered sugar', 'confectioner sugar': 'powdered sugar',
  'light brown sugar': 'brown sugar', 'dark brown sugar': 'brown sugar', 'soft brown sugar': 'brown sugar',
  'capsicum': 'bell pepper', 'sweet pepper': 'bell pepper', 'red pepper': 'bell pepper', 'green pepper': 'bell pepper',
  'yellow pepper': 'bell pepper', 'red bell pepper': 'bell pepper', 'green bell pepper': 'bell pepper', 'yellow bell pepper': 'bell pepper',
  'courgette': 'zucchini', 'aubergine': 'eggplant', 'rocket': 'arugula', 'beetroots': 'beetroot', 'beet': 'beetroot',
  'double cream': 'heavy cream', 'whipping cream': 'heavy cream', 'heavy whipping cream': 'heavy cream', 'single cream': 'cream',
  'minced beef': 'ground beef', 'beef mince': 'ground beef', 'mince': 'ground beef', 'minced meat': 'ground beef',
  'extra virgin olive oil': 'olive oil', 'evoo': 'olive oil', 'rapeseed oil': 'vegetable oil', 'canola oil': 'vegetable oil',
  'sunflower oil': 'vegetable oil', 'neutral oil': 'vegetable oil', 'cooking oil': 'vegetable oil',
  'bicarbonate of soda': 'baking soda', 'bicarb': 'baking soda', 'bicarbonate soda': 'baking soda', 'sodium bicarbonate': 'baking soda',
  'kosher salt': 'salt', 'sea salt': 'salt', 'table salt': 'salt', 'flaky salt': 'salt', 'fine salt': 'salt',
  'black pepper': 'pepper', 'ground black pepper': 'pepper', 'white pepper': 'white pepper',
  'chilli': 'chili pepper', 'chili': 'chili pepper', 'chile': 'chili pepper', 'red chili': 'chili pepper', 'green chili': 'chili pepper',
  'red chilli': 'chili pepper', 'green chilli': 'chili pepper', 'chilli pepper': 'chili pepper',
  'red pepper flake': 'chili flake', 'chilli flake': 'chili flake', 'crushed red pepper': 'chili flake', 'chili flakes': 'chili flake',
  'garbanzo bean': 'chickpea', 'garbanzo': 'chickpea', 'chick pea': 'chickpea',
  'chopped tomato': 'canned tomato', 'diced tomato': 'canned tomato', 'crushed tomato': 'canned tomato', 'plum tomato': 'tomato',
  'tinned tomato': 'canned tomato', 'whole peeled tomato': 'canned tomato', 'canned chopped tomato': 'canned tomato',
  'passata': 'tomato sauce', 'tomato puree': 'tomato paste', 'tomato purée': 'tomato paste',
  'natural yogurt': 'yogurt', 'plain yogurt': 'yogurt', 'yoghurt': 'yogurt', 'natural yoghurt': 'yogurt', 'plain yoghurt': 'yogurt',
  'greek yoghurt': 'greek yogurt',
  'parmigiano reggiano': 'parmesan', 'parmesan cheese': 'parmesan', 'grated parmesan': 'parmesan',
  'cheddar cheese': 'cheddar', 'mozzarella cheese': 'mozzarella', 'feta cheese': 'feta',
  'whole milk': 'milk', 'skim milk': 'milk', 'semi skimmed milk': 'milk', '2% milk': 'milk',
  'unsalted butter': 'butter', 'salted butter': 'butter',
  'rolled oat': 'oat', 'porridge oat': 'oat', 'old fashioned oat': 'oat', 'rolled oats': 'oat',
  'breadcrumb': 'bread crumb', 'panko': 'bread crumb', 'panko bread crumb': 'bread crumb',
  'corn flour': 'cornstarch', 'cornflour': 'cornstarch', 'corn starch': 'cornstarch',
  'spaghetti pasta': 'spaghetti', 'penne pasta': 'pasta', 'dried pasta': 'pasta',
  'basmati rice': 'rice', 'long grain rice': 'rice', 'white rice': 'rice', 'jasmine rice': 'rice', 'brown rice': 'rice',
  'chicken breast fillet': 'chicken breast', 'skinless chicken breast': 'chicken breast', 'boneless chicken breast': 'chicken breast',
  'boneless skinless chicken breast': 'chicken breast', 'chicken breast half': 'chicken breast',
  'chicken stock cube': 'chicken stock', 'chicken broth': 'chicken stock', 'vegetable broth': 'vegetable stock', 'beef broth': 'beef stock',
  'veg stock': 'vegetable stock', 'stock cube': 'chicken stock', 'bouillon cube': 'chicken stock',
  'dry white wine': 'white wine', 'dry red wine': 'red wine',
  'egg white': 'egg white', 'egg yolk': 'egg yolk', 'large egg': 'egg',
  'cos lettuce': 'lettuce', 'romaine lettuce': 'lettuce', 'romaine': 'lettuce', 'iceberg lettuce': 'lettuce',
  'baby spinach': 'spinach', 'fresh spinach': 'spinach', 'button mushroom': 'mushroom', 'cremini mushroom': 'mushroom',
  'chestnut mushroom': 'mushroom', 'white mushroom': 'mushroom',
  'fresh ginger': 'ginger', 'root ginger': 'ginger', 'garlic clove': 'garlic', 'clove garlic': 'garlic', 'clove of garlic': 'garlic',
  'sesame seeds': 'sesame seed', 'toasted sesame seed': 'sesame seed', 'toasted sesame oil': 'sesame oil',
  'soya sauce': 'soy sauce', 'light soy sauce': 'soy sauce', 'dark soy sauce': 'soy sauce',
  'apple cider vinegar': 'vinegar', 'white wine vinegar': 'vinegar', 'red wine vinegar': 'vinegar', 'rice vinegar': 'vinegar',
  'semi sweet chocolate chip': 'chocolate chip', 'chocolate chips': 'chocolate chip',
  'peanut butter': 'peanut butter', 'tinned tuna': 'tuna', 'canned tuna': 'tuna',
  'pork mince': 'ground pork', 'turkey mince': 'ground turkey', 'lamb mince': 'ground lamb', 'minced pork': 'ground pork',
  'prawn': 'shrimp', 'king prawn': 'shrimp', 'streaky bacon': 'bacon', 'back bacon': 'bacon', 'smoked bacon': 'bacon',
  'whole wheat flour': 'whole wheat flour', 'wholemeal flour': 'whole wheat flour', 'whole wheat pasta': 'whole wheat pasta',
  'ice cube': 'ice', 'ice cubes': 'ice', 'maple syrup': 'maple syrup', 'tomatoes': 'tomato', 'cherry tomatoes': 'cherry tomato',
}

/** Words that describe size, state or quality but do not change what you buy. */
const NOISE = new Set([
  'fresh', 'freshly', 'large', 'medium', 'small', 'big', 'extra', 'ripe', 'overripe', 'raw', 'organic', 'good', 'quality', 'whole',
  'boneless', 'skinless', 'lean', 'baby', 'young', 'firm', 'hard', 'soft', 'dried', 'ground', 'grated', 'chopped', 'diced',
  'minced', 'sliced', 'crushed', 'shredded', 'peeled', 'cooked', 'uncooked', 'toasted', 'unsalted', 'salted', 'optional',
  'plain', 'light', 'heaping', 'heaped', 'level', 'packed', 'sifted', 'finely', 'roughly', 'coarsely', 'thinly', 'approximately',
  'about', 'of', 'the', 'a', 'an', 'some', 'any', 'more', 'your', 'favorite', 'favourite', 'best', 'store', 'bought', 'homemade',
  'room', 'temperature', 'cold', 'warm', 'boiling', 'melted', 'softened', 'thawed', 'seedless', 'pitted', 'halved',
])
/** "ground" is noise for most things but not for ground beef, ground cumin is cumin. */
const KEEP_WITH = new Set(['ground beef', 'ground pork', 'ground lamb', 'ground turkey', 'ground chicken', 'ground almond', 'ground almonds'])

const NO_SINGULAR = new Set(['hummus', 'couscous', 'asparagus', 'molasses', 'lemongrass', 'swiss', 'citrus', 'watercress', 'cress', 'bass', 'grass', 'brussels', 'oats', 'species', 'series', 'glass', 'moss', 'chassis', 'us', 'ss'])

export function singularize(word: string): string {
  if (word.length < 4 || NO_SINGULAR.has(word)) return word
  if (word === 'leaves') return 'leaf'
  if (word === 'loaves') return 'loaf'
  if (word === 'halves') return 'half'
  if (word === 'knives') return 'knife'
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y'
  if (/(tomato|potato|mango|avocado|hero|volcano|jalapeno)es$/.test(word)) return word.slice(0, -2)
  if (/(ch|sh|x|ss|zz)es$/.test(word)) return word.slice(0, -2)
  if (word.endsWith('ss') || word.endsWith('us') || word.endsWith('is')) return word
  if (word.endsWith('s')) return word.slice(0, -1)
  return word
}

function stripAccents(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '')
}

/** Normalise an item name to a key. Idempotent. */
export function normalizeItemKey(name: string): string {
  let s = stripAccents(name.toLowerCase())
  s = s.replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9%\s-]/g, ' ').replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim()
  if (SYNONYMS[s]) return SYNONYMS[s]
  const words = s.split(' ').filter(Boolean)
  const joined = words.join(' ')
  const keepGround = [...KEEP_WITH].some((k) => joined.includes(k.replace(/s$/, '')))
  const kept = words.filter((w) => !(NOISE.has(w) && !(w === 'ground' && keepGround)))
  if (kept.length === 0) return words.length ? singularize(words[words.length - 1]) : ''
  kept[kept.length - 1] = singularize(kept[kept.length - 1])
  const out = kept.join(' ')
  if (SYNONYMS[out]) return SYNONYMS[out]
  // synonym on the singular of the full phrase, and on trailing sub-phrases ("crispy red onion" -> "red onion" is fine as-is)
  return out
}
