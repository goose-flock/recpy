# Recpy data model

SQLite on device (`expo-sqlite`). Source: `src/data/schema.ts` (versioned migrations, `PRAGMA user_version`),
`src/data/db.ts`, `src/data/repo/*` (`createRepos(db)`).

## Conventions
- Every table has `id TEXT`, `updated_at` (epoch ms) and `deleted` (0/1). Deletes are soft. Repos stamp `updated_at`.
- Real units in storage: grams, millilitres, seconds, plus a canonical `unit` id for what the recipe wrote (`cup`, `clove`,
  `can`, see `src/lib/units.ts`). The display system (metric / US) is a setting.
- A calendar day ("Tuesday's dinner") is a `YYYY-MM-DD` string, never epoch ms: a timezone change must not move a meal.
- Never edit a shipped migration; append a new one.
- Sync: `changedSince(ctx, cursor)` returns changed rows (tombstones included) per table in `SYNC_TABLES`; `applyRemote`
  is last-writer-wins on `updated_at`. A test asserts `SYNC_TABLES` equals the set of tables, so a new table cannot be forgotten.

## Tables

| Aggregate | Tables | Notes |
| --- | --- | --- |
| Recipe | `recipe`, `recipe_ingredient`, `recipe_step`, `recipe_tag`, `recipe_note` | `servings` is the yield the ingredient amounts are written for. Ingredients keep the `raw` line, the parsed `quantity`/`quantity_max`/`unit`/`item`/`prep`/`note`, the merge key `item_key`, `optional`, the container size (`package_*`) and a parse `confidence` (show `raw` when low). Steps carry `timers` detected in the text. `nutrition` is declared per-serving JSON. `external_id` + `source` make imports idempotent. |
| Pantry | `pantry_item` | name, `item_key`, optional amount, `location` (fridge/freezer/pantry), `expires_on`, `use_soon` for leftovers |
| Plan | `meal_plan`, `meal_plan_entry` | one plan per week (`week_start`); one entry per (plan, day, slot) with id `planId:day:slot`; `locked` keeps a meal through regeneration; `status` planned/cooked/skipped; `reasons` JSON is why the planner chose it |
| Cooking | `cook_session`, `cook_session_step`, `cook_timer` | one open session per recipe (starting again resumes); servings cooked; per-step done/skipped; substitutions and skips as JSON; timers hold `ends_at` while running and `remaining_sec` while paused |
| Shopping | `shopping_list`, `shopping_list_item`, `item_aisle` | a saved projection of a plan; `line_key` (item key + unit family) lets ticks survive regeneration; `handoff_id` records the last Pantri event; `item_aisle` are the user's aisle corrections |
| Profile | `profile` (single row `me`), `setting` | diets, allergens, dislikes, equipment, cuisine likes (-2..2); settings are key/value rows with typed defaults (`DEFAULT_SETTINGS`) |

## Behaviour worth knowing

- **Ingredient parsing happens once, at write time.** `recipes.create` parses `{ line }` inputs (or takes a parsed
  ingredient from an importer). Planning, scaling, matching and the list read numbers, not strings.
- **Search** (`recipes.list({ search })`) matches title, description, cuisine, tags and ingredient names; plural-tolerant on
  ingredients ("eggs" finds `egg`). Parameters are bound, never interpolated.
- **Finishing a cook** (`cook.finish`) writes the session, bumps `recipe.cook_count`/`last_cooked_at`, copies rating and
  would-cook-again to the recipe, marks the plan entry cooked and cancels running timers, in one transaction.
- **Deleting a recipe** (`recipes.remove`) soft-deletes it with its children and, in the same transaction, removes its planned
  and skipped plan entries and abandons its open cook session. Cooked entries stay as history: they lose the recipe id and
  keep the recipe's title, so the week still says what was cooked (a cooked entry made by Cook has no title of its own, so
  the title is copied from the soft-deleted recipe row). `remove` returns a receipt of what it changed and
  `recipes.restore(receipt)` is Undo: one transaction that brings back the same recipe id, its children, its removed
  entries (a slot filled again meanwhile is skipped), cooked history, open sessions and timers that have not run out.
  `recipes.sweepOrphans` applies the same rules to rows left by older versions or arriving by sync (only rows whose recipe
  id has no live recipe). It runs on **every** app start, on purpose: sync can bring orphans back later, so a one-time
  cleanup would not stay clean. A failure is logged and never blocks start.
- **Regenerating a week** (`generateWeek`) replaces only entries that are unlocked and still `planned`. Cooked and locked
  meals keep their slots and count towards variety.
- **Shopping list regeneration** keeps the tick of any line whose `line_key` is still present and keeps the handoff record.
- **Scaling** never touches declared nutrition (per serving). Cook time does not scale; the UI should not pretend it does.
- **Diet and allergen filters are keyword checks on ingredient names** (`rank.ts: exclusionReason`). They are a
  convenience, not a safety guarantee: a recipe that hides an allergen in "sauce" passes. The UI must say so.

## Not in this layer
Images on disk (Paprika photos come back as base64 in the import summary), network fetching of recipe URLs, notifications for timers, sync, and anything Honk.
