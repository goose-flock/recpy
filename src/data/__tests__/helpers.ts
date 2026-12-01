// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { openMemoryDb } from '../testDb'
import { createRepos } from '../repo'

export async function setup(start = 1_700_000_000_000) {
  const db = await openMemoryDb()
  let t = start
  const now = () => (t += 1000)
  const repos = createRepos(db, { now })
  const clock = { get: () => t, set: (v: number) => (t = v) }
  return { db, repos, now, clock, t0: start }
}

export const PANCAKES = {
  title: 'Fluffy Pancakes',
  servings: 4,
  prepSec: 600,
  cookSec: 900,
  cuisine: 'American',
  tags: ['Breakfast', 'quick'],
  ingredients: [
    { line: '190 g plain flour' }, { line: '2 tsp baking powder' }, { line: '2 tbsp sugar' }, { line: '300 ml milk' },
    { line: '2 eggs' }, { line: '30 g butter, melted' }, { line: 'salt', group: 'Pinch' },
  ],
  steps: [{ text: 'Mix the dry ingredients.' }, { text: 'Add the wet and stir until smooth.' }, { text: 'Cook 2 to 3 minutes per side until golden.' }],
}

export const RAMEN = {
  title: 'Miso Ramen',
  servings: 2,
  totalSec: 2700,
  cuisine: 'Japanese',
  tags: ['soup'],
  ingredients: [{ line: '200 g ramen noodles' }, { line: '3 tbsp miso paste' }, { line: '2 eggs' }, { line: '3 green onions, sliced' }],
  steps: [{ text: 'Boil the noodles for 4 minutes.' }, { text: 'Whisk the miso into hot stock and pour over.' }],
}
