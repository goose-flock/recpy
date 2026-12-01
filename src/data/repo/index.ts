// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import type { Db } from '../db'
import type { RepoOptions } from './base'
import { createCookRepo } from './cook'
import { createPantryRepo } from './pantry'
import { createPlanRepo } from './plan'
import { createProfileRepo } from './profile'
import { createRecipeRepo } from './recipe'
import { createShoppingRepo } from './shopping'

export function createRepos(db: Db, opts?: RepoOptions) {
  return {
    recipes: createRecipeRepo(db, opts),
    pantry: createPantryRepo(db, opts),
    plans: createPlanRepo(db, opts),
    cook: createCookRepo(db, opts),
    shopping: createShoppingRepo(db, opts),
    profile: createProfileRepo(db, opts),
  }
}
export type Repos = ReturnType<typeof createRepos>

export * from './base'
export * from './cook'
export * from './pantry'
export * from './plan'
export * from './profile'
export * from './recipe'
export * from './shopping'
