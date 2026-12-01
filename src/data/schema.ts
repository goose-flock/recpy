// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/* shared-candidate: to move into the flock's shared data package (the Migration shape, the SYNC columns and the rules below; the tables stay in Recpy). */
/**
 * Versioned SQLite migrations.
 *
 * Rules (shared-candidate: the runner and the conventions move to
 * the flock's shared data package; the tables below stay here):
 *  - Never edit a shipped migration; append a new one.
 *  - Every table carries id (TEXT pk), updated_at (epoch ms) and deleted (0/1) so a
 *    recpy-api blob sync can push/pull any row and soft-delete it.
 *  - Real units everywhere: grams, millilitres, seconds. Display system is a setting.
 *  - Dates that mean a calendar day ("Tuesday's dinner") are ISO strings YYYY-MM-DD,
 *    not epoch ms, so a timezone change never moves a meal to another day.
 */

export interface Migration {
  version: number
  name: string
  sql: string
}

const SYNC = `updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0`

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial',
    sql: `
-- ── Recipes ─────────────────────────────────────────────────────────────────
CREATE TABLE recipe (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  normalized_title TEXT NOT NULL,
  description TEXT,
  source TEXT NOT NULL DEFAULT 'manual',     -- manual | jsonld | microdata | paprika | text | seed | ai
  source_url TEXT,
  external_id TEXT,                          -- dedupe key for imports (paprika uid, url)
  image_url TEXT,
  author TEXT,
  cuisine TEXT,
  category TEXT,
  servings REAL NOT NULL DEFAULT 4,          -- the yield the ingredient amounts are written for
  servings_max REAL,                         -- "serves 4-6"
  yield_label TEXT,                          -- servings | cookies | loaf ...
  prep_sec INTEGER,
  cook_sec INTEGER,
  total_sec INTEGER,
  difficulty TEXT,                           -- easy | medium | hard
  nutrition TEXT,                            -- JSON: declared per-serving {kcal,proteinG,carbG,fatG,fiberG,sugarG,sodiumMg,servingSize}
  equipment TEXT NOT NULL DEFAULT '[]',      -- JSON array
  rating INTEGER,                            -- the user's own 1..5
  favorite INTEGER NOT NULL DEFAULT 0,
  would_cook_again INTEGER,                  -- null unknown, 1 yes, 0 no
  last_cooked_at INTEGER,
  cook_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  ${SYNC}
);
CREATE INDEX recipe_title ON recipe(normalized_title);
CREATE INDEX recipe_updated ON recipe(updated_at);
CREATE UNIQUE INDEX recipe_external ON recipe(source, external_id) WHERE external_id IS NOT NULL AND deleted = 0;

CREATE TABLE recipe_ingredient (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipe(id),
  position INTEGER NOT NULL,
  group_label TEXT,                          -- "For the sauce"
  raw TEXT NOT NULL,                         -- the line as written; always shown if confidence is low
  quantity REAL,                             -- null: "to taste"
  quantity_max REAL,                         -- high end of a range
  unit TEXT,                                 -- canonical unit id (src/lib/units.ts), null for plain counts
  item TEXT NOT NULL,
  item_key TEXT NOT NULL,                    -- normalised, merges across recipes
  prep TEXT,
  note TEXT,
  optional INTEGER NOT NULL DEFAULT 0,
  package_quantity REAL,                     -- size of one can / jar / pack
  package_unit TEXT,
  confidence REAL NOT NULL DEFAULT 1,
  ${SYNC}
);
CREATE INDEX recipe_ingredient_recipe ON recipe_ingredient(recipe_id, position);
CREATE INDEX recipe_ingredient_key ON recipe_ingredient(item_key);

CREATE TABLE recipe_step (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipe(id),
  position INTEGER NOT NULL,
  section TEXT,
  instruction TEXT NOT NULL,
  timers TEXT NOT NULL DEFAULT '[]',         -- JSON [{label, seconds, secondsMax}] detected in the text
  ${SYNC}
);
CREATE INDEX recipe_step_recipe ON recipe_step(recipe_id, position);

CREATE TABLE recipe_tag (
  id TEXT PRIMARY KEY,                       -- recipe_id:tag, so a tag is never duplicated
  recipe_id TEXT NOT NULL REFERENCES recipe(id),
  tag TEXT NOT NULL,
  ${SYNC}
);
CREATE INDEX recipe_tag_tag ON recipe_tag(tag);
CREATE INDEX recipe_tag_recipe ON recipe_tag(recipe_id);

CREATE TABLE recipe_note (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipe(id),
  at INTEGER NOT NULL,
  text TEXT NOT NULL,
  ${SYNC}
);
CREATE INDEX recipe_note_recipe ON recipe_note(recipe_id, at);

-- ── Fridge and pantry ───────────────────────────────────────────────────────
CREATE TABLE pantry_item (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  item_key TEXT NOT NULL,
  quantity REAL,                             -- null: "I have some"
  unit TEXT,
  location TEXT NOT NULL DEFAULT 'fridge',   -- fridge | freezer | pantry
  expires_on TEXT,                           -- YYYY-MM-DD
  use_soon INTEGER NOT NULL DEFAULT 0,       -- leftovers and anything to finish first
  note TEXT,
  ${SYNC}
);
CREATE INDEX pantry_key ON pantry_item(item_key);

-- ── Week plan ───────────────────────────────────────────────────────────────
CREATE TABLE meal_plan (
  id TEXT PRIMARY KEY,
  week_start TEXT NOT NULL,                  -- YYYY-MM-DD, Monday by default (setting week_starts_on)
  name TEXT,
  default_servings REAL NOT NULL DEFAULT 2,
  ${SYNC}
);
CREATE UNIQUE INDEX meal_plan_week ON meal_plan(week_start) WHERE deleted = 0;

CREATE TABLE meal_plan_entry (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES meal_plan(id),
  day TEXT NOT NULL,                         -- YYYY-MM-DD
  slot TEXT NOT NULL DEFAULT 'dinner',       -- breakfast | lunch | dinner | snack
  recipe_id TEXT REFERENCES recipe(id),      -- null for "eating out" / free-text meals
  title TEXT,                                -- shown when there is no recipe
  servings REAL NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0,         -- regenerate keeps locked entries
  status TEXT NOT NULL DEFAULT 'planned',    -- planned | cooked | skipped
  reasons TEXT NOT NULL DEFAULT '[]',        -- JSON: why the planner picked it
  cook_session_id TEXT,
  ${SYNC}
);
CREATE INDEX meal_plan_entry_plan ON meal_plan_entry(plan_id, day);
CREATE INDEX meal_plan_entry_recipe ON meal_plan_entry(recipe_id);

-- ── Cooking ─────────────────────────────────────────────────────────────────
CREATE TABLE cook_session (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipe(id),
  entry_id TEXT REFERENCES meal_plan_entry(id),
  started_at INTEGER NOT NULL,
  completed_at INTEGER,
  servings REAL NOT NULL,                    -- what was cooked (drives the scale factor)
  phase TEXT NOT NULL DEFAULT 'prep',        -- prep | cooking | finished | abandoned
  current_step INTEGER NOT NULL DEFAULT 0,
  rating INTEGER,
  would_cook_again INTEGER,
  substitutions TEXT NOT NULL DEFAULT '[]',  -- JSON [{original, replacement}]
  skipped TEXT NOT NULL DEFAULT '[]',        -- JSON [{what, reason}]
  notes TEXT,
  ${SYNC}
);
CREATE INDEX cook_session_recipe ON cook_session(recipe_id, started_at);
CREATE INDEX cook_session_started ON cook_session(started_at);

CREATE TABLE cook_session_step (
  id TEXT PRIMARY KEY,                       -- session_id:position
  session_id TEXT NOT NULL REFERENCES cook_session(id),
  position INTEGER NOT NULL,
  done_at INTEGER,
  skipped INTEGER NOT NULL DEFAULT 0,
  ${SYNC}
);
CREATE INDEX cook_session_step_session ON cook_session_step(session_id, position);

-- Timers hold absolute end times, not a ticking counter, so they survive the app
-- being killed.
CREATE TABLE cook_timer (
  id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES cook_session(id),
  step_position INTEGER,
  label TEXT NOT NULL,
  duration_sec INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',    -- running | paused | done | cancelled
  started_at INTEGER NOT NULL,
  ends_at INTEGER,                           -- while running
  remaining_sec INTEGER,                     -- while paused
  ${SYNC}
);
CREATE INDEX cook_timer_session ON cook_timer(session_id);
CREATE INDEX cook_timer_status ON cook_timer(status);

-- ── Shopping list (a saved projection of the plan) ──────────────────────────
CREATE TABLE shopping_list (
  id TEXT PRIMARY KEY,
  plan_id TEXT REFERENCES meal_plan(id),
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  handoff_id TEXT,                           -- id of the last Pantri handoff event sent
  handed_off_at INTEGER,
  unit_system TEXT NOT NULL DEFAULT 'metric',
  ${SYNC}
);

CREATE TABLE shopping_list_item (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES shopping_list(id),
  line_key TEXT NOT NULL,                    -- item_key + unit family, stable across regenerations
  item_key TEXT NOT NULL,
  name TEXT NOT NULL,
  quantity REAL,
  unit TEXT,
  aisle TEXT NOT NULL,
  shelf TEXT,
  position INTEGER NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  optional INTEGER NOT NULL DEFAULT 0,
  recipes TEXT NOT NULL DEFAULT '[]',        -- JSON [{recipeId, title}]
  note TEXT,
  ${SYNC}
);
CREATE INDEX shopping_list_item_list ON shopping_list_item(list_id, position);

-- The user's own corrections to the aisle table ("oat milk goes in Dairy for me").
CREATE TABLE item_aisle (
  id TEXT PRIMARY KEY,                       -- the item_key
  aisle TEXT NOT NULL,
  shelf TEXT,
  ${SYNC}
);

-- ── Profile and settings ────────────────────────────────────────────────────
CREATE TABLE profile (
  id TEXT PRIMARY KEY,                       -- always 'me'
  name TEXT,
  household_size INTEGER NOT NULL DEFAULT 2,
  diets TEXT NOT NULL DEFAULT '[]',          -- JSON: vegetarian, vegan, gluten-free ...
  allergens TEXT NOT NULL DEFAULT '[]',      -- JSON item words to never suggest
  dislikes TEXT NOT NULL DEFAULT '[]',
  equipment TEXT NOT NULL DEFAULT '[]',
  cuisines TEXT NOT NULL DEFAULT '{}',       -- JSON {cuisine: -2..2} how much the user likes it
  ${SYNC}
);

CREATE TABLE setting (
  id TEXT PRIMARY KEY,
  value TEXT NOT NULL,                       -- JSON
  ${SYNC}
);
`,
  },
]

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version
