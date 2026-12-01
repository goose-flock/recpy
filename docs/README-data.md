# Recpy data layer

Plain TypeScript: no React, no Expo imports except one lazy `import('expo-sqlite')` in `src/data/db.ts`. Everything
runs headless under `npm test` (Node 22+, `node:sqlite` in memory). The Expo app is built around it and only calls what
is described here.

It is free and complete without an account or AI. Honk (not on sale yet) could call the same functions and fill the same
tables.

```
 web page HTML ─ html.ts ─┬─ jsonld.ts ──┐
                          └─ microdata.ts ┤
 .paprikarecipes ─ zip.ts ─ paprika.ts ──┼─ ImportedRecipe ─ to-repo.ts ─┐
 pasted text ─ text-recipe.ts ───────────┘   (ingredient-line.ts, steps.ts)│
                                                                           ▼
   plan/ (pure)                                   data/ (SQLite, repo/)    recipes ingredients steps tags notes
   ├ rank.ts      score a recipe, decide tonight   ◀────────────────────────  pantry_item
   ├ planner.ts   fill a week                      ◀────────────────────────  meal_plan, meal_plan_entry
   ├ match.ts     fridge vs recipe                 ◀────────────────────────  cook_session, cook_session_step, cook_timer
   ├ scale.ts     servings scaling                                            shopping_list, shopping_list_item, item_aisle
   ├ shopping.ts  week -> merged, aisle-grouped list                          profile, setting
   ├ macros.ts    per-serving estimate + uncertainty
   ├ handoff.ts   Pantri / Nibbl events (docs/flock-events.md)
   └ service.ts   glue: repositories <-> the pure modules
```

## Folders

| Folder | What it does | Entry points |
| --- | --- | --- |
| `src/lib/` | Units and conversions, fractions, item-name normalisation, the food table (aisle, density, piece weight, macros), text helpers | `lookupUnit`, `normalizeItemKey`, `aisleFor`, `toGrams` |
| `src/import/` | Everything that turns something into an `ImportedRecipe`, and the Paprika export. Parsers never throw; problems come back as `warnings` | `importRecipesFromHtml`, `importPaprika`, `importRecipeFromText`, `importLooseText` (headingless text and captions), `parseIngredientLine`, `importRecipes` (into the DB), `exportPaprika` |
| `src/data/` | `schema.ts` (versioned migrations, 16 tables), `db.ts` (adapter + `openMemoryDb`), `repo/*` (one factory per aggregate) | `openDb()`, `openMemoryDb()`, `createRepos(db)` |
| `src/plan/` | Pure planning code plus `service.ts` | `planWeek`, `decideTonight`, `projectShoppingList`, `matchRecipe`, `scaleAmount`, `estimateMacros`, `buildPantriListEvent`, `generateWeek`, `shoppingForWeek` |
| `src/cook/` | Timer maths (absolute end times) | `remainingSec`, `effectiveStatus` |

## Tables

`recipe`, `recipe_ingredient`, `recipe_step`, `recipe_tag`, `recipe_note`, `pantry_item`, `meal_plan`, `meal_plan_entry`,
`cook_session`, `cook_session_step`, `cook_timer`, `shopping_list`, `shopping_list_item`, `item_aisle`, `profile`, `setting`.
See `docs/data-model.md` for what each holds and the behaviours worth knowing.

## First launch

```ts
const db = await openDb()                 // migrates, WAL, foreign keys
const repos = createRepos(db)
await repos.profile.saveSettings({ unitSystem: 'metric', weekStartsOn: 1 })
```

## Import

```ts
// a web page (the app fetches the HTML; this layer never touches the network)
const { recipes, warnings } = importRecipesFromHtml(html, { url })
// a Paprika export; pass an fflate-backed Codec on device
const parsed = await importPaprika(bytes /*, codec */)
const summary = await importRecipes(repos, recipes, warnings)   // { created, skipped, failed, images, recipeIds, warnings }
```

Idempotent on (`source`, `external_id`), then `source_url`, then the title for text imports. Embedded Paprika photos come
back in `summary.images` as base64; writing them to storage is the app's job.

```ts
// text with no Ingredients / Method headings: a caption under a video, a note from a friend
const loose = importLooseText(caption)            // ImportedRecipe | null; null with < 2 ingredients or no step
// a library back out, as a file Paprika (and Recpy's own import) reads
const bytes = exportPaprika(await repos.recipes.all(), images /* recipeId -> base64 */, codec /* ExportCodec */)
```

`importLooseText` (`src/import/loose-text.ts`) is for what a person writes under a video. It drops emoji, hashtags,
@mentions, links and "link in bio" lines; sorts each line (yield or time, numbered or imperative step, a comma list with
two or more quantity-led parts, a quantity-led ingredient, a known food of at most four words, a long line as a step, the
first short line as the title); and splits a step line at ", " or ". " where the next part starts with a cooking verb
(the verb list is fixed in the file). Fixtures and their expected JSON are in `src/import/fixtures/captions/`; a new
caption shape becomes a fixture: write the caption yourself (never paste someone's post) and add `<n>-<name>.txt` and its
expected `<n>-<name>.json` (the test compares both; `null` for a text that is not a recipe).

`exportPaprika` (`src/import/paprika-export.ts`) writes one gzipped JSON per recipe into a zip, with `uid` = the recipe id,
so importing the file again is idempotent. Not written: cook history, plans, step sections (Paprika has none). The zip and
gzip writer is injected (`ExportCodec`); the app passes the fflate one from `src/features/files/codec.ts`.

## Plan, list, handoff

```ts
const { weekStart, result } = await generateWeek(repos, { day: today, today, now: Date.now() })
const { projection } = await shoppingForWeek(repos, weekStart, { today, save: true })   // saved list keeps its ticks
const event = await pantriHandoffForWeek(repos, weekStart, Date.now())                  // see docs/flock-events.md
```

## App layer (library, import, files, Week, You)

Not part of the data layer, but it reads it and is worth knowing about here:

- `src/features/add/` turns a paste into a preview: `classifyPaste` (link, caption, recipe), `reduceFlow` (the pure Add
  state machine), `createPageFetcher` (the only network read of a page, injectable fetch), `saveImported` (recipe first,
  picture in the background; a remote picture address is never stored).
- `src/features/files/` is the one place for the phone's files: `images.ts` (pure: names, sniffing, a capped download),
  `files.ts` (expo-file-system, document picker, sharing, photo picker), `ownPhoto.ts` (Finish's own photo), `codec.ts`.
- `recipes.update(id, { imageUrl: '' })` is how a picture is removed: the repository reads `null` as "leave it", so an
  empty string means none and every screen draws `pictureUri(imageUrl)` (empty and remote addresses draw nothing).
- `src/features/week/` has the Week sheet's model and the plain-text shopping list for the share sheet.
