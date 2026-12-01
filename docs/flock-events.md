# Flock events leaving Recpy

Status: **contract written by Recpy, receivers not built yet.** Pantri and Nibbl have not implemented anything below;
the sending side exists and is tested (`src/plan/handoff.ts`, `src/plan/shopping.ts`, `src/plan/macros.ts`,
`src/plan/__tests__/handoff.test.ts`). Where this document describes what a receiver does, it is a proposal, not
something Pantri or Nibbl does today.

## Principles

The apps of The Goose Flock work alone and talk to each other only on the phone:

1. **No cross-app API calls and no account.** An event is a plain JSON document handed to the other app on the same
   phone. It works offline, signed out, with no subscription. Nothing in an event needs Honk.
2. **Versioned.** Every event has `v: 1` and a `type`. A receiver ignores events with a `v` it does not know and tells
   the user the other app is newer.
3. **Idempotent.** `id` is a hash of the content (not of the send time), so sending the same plan twice produces the same
   id. A receiver that has seen the id does nothing. `sourceRef` names the thing the event is about (a plan, a cook
   session) so a changed re-send updates instead of duplicating.
4. **Untrusted input.** A receiver validates every field as if a user had typed it.
   Unknown fields are ignored. Strings are length-capped (name 120, note 300, title 120). More than 300 items is
   rejected.
5. **The sender does the thinking, the receiver does the storing.** Recpy has already merged, scaled and grouped; the
   receiver does not need Recpy's recipe model, only this shape.

## Transport (proposed)

Proposed web fallback: `https://<app>.gooseapps.eu/handoff#p=<base64url(JSON)>`. No such route exists yet; it is a proposal. The native route comes first:

| Route | Use | Limit |
| --- | --- | --- |
| **Android intent** to the receiver's package with action `eu.gooseapps.flock.action.IMPORT_EVENT` and the JSON as a string extra `event` | Normal route between installed apps. Package ids: Pantri `eu.gooseapps.flock.pantri`, Nibbl `eu.gooseapps.flock.nibbl`, Recpy `eu.gooseapps.flock.recpy`. | ~100 KB (Binder limit is 1 MB; stay well under) |
| **Deep link fragment** `#p=<base64url(JSON)>` (`encodeFragment` / `decodeFragment`) | Web apps, and a native app opened from a link. | **8192 bytes** of JSON. `encodeFragment` returns `{ ok: false, reason: 'too-large' }` above it. |
| **Shared file** (`.flock.json`, share sheet) | A list too large for the other two. | none |

Proposed: if the receiver is not installed, the sender would offer the web route or the file; it never blocks the user's
own list. Recpy keeps the shopping list itself either way (the list screen works without Pantri).

A realistic week (7 dinners, 36 lines) is about 6 KB in this compact form and fits a link; `src/__tests__/integration.test.ts`
asserts that for the five fixture recipes. A week with many more lines falls back to the intent or file route.

## Event 1: `recpy.shopping_list` (Recpy to Pantri)

Built by `buildPantriListEvent`, from `projectShoppingList` (`src/plan/shopping.ts`). What the projection does:
merges the same item across the planned recipes by `itemKey`, scales each recipe by `plannedServings / recipeYield`,
adds amounts within mass, within volume and within one count unit, bridges mass/volume/count for foods in the food table
(2 onions + 300 g onion becomes 4 onions; `approximate: true`), subtracts the pantry, leaves off staples (salt, pepper,
water, small amounts of cooking oil, listed under `covered`), rounds **up** to something buyable (65 g becomes 70 g, 0.5 lemon
becomes 1 lemon, 3 cloves of garlic become 1 head), and groups by aisle in store order.

### Shape

```ts
interface PantriListEvent {
  v: 1
  type: 'recpy.shopping_list'
  source: 'recpy'
  id: string                 // 16 hex chars, hash of (sourceRef, items). Same content, same id.
  issuedAt: number           // epoch ms. Not part of the id.
  sourceRef: string          // 'recpy:plan:<planId>'. One Pantri list per sourceRef.
  title: string              // 'Week of 2026-11-02'
  unitSystem: 'metric' | 'us'
  recipes: { recipeId: string; title: string; servings: number }[]   // the meals behind the list (servings summed)
  items: PantriListItem[]    // in store order: aisle order, then shelf, then name
  covered: { name: string; reason: 'staple' | 'pantry' | 'pantry-unknown-amount' }[]   // informational
}

interface PantriListItem {
  key: string                // 'itemKey|unitFamily', e.g. 'flour|mass', 'garlic|head'. Stable across re-sends.
  name: string               // display name, capitalised
  quantity: number | null    // null: no amount ("lemon wedges, for serving")
  unit: string | null        // canonical unit id (below); null for plain counts
  display: string            // ready to show: '500 g', '2 cans', '1 1/2 cups'. Authoritative for display.
  aisle: Aisle               // Pantri's category ids, unchanged
  shelf?: string             // finer grouping inside the aisle: 'spices' | 'oils' | 'sauces' | 'baking' | 'dry' | 'canned' | 'nuts' | 'herbs' | 'sweet' | 'spreads' | 'dried fruit' | 'alcohol'
  optional?: true            // only optional in every recipe that wants it
  approximate?: true         // units were merged through density or piece weights
  note?: string              // 'you have some (40% of it)', 'check your pantry: amounts in different units'
  recipes: number[]          // indexes into event.recipes
}

type Aisle = 'Produce' | 'Dairy & Eggs' | 'Meat & Seafood' | 'Pantry' | 'Frozen' | 'Bakery' | 'Beverages' | 'Snacks' | 'Other'
```

`Aisle` is Pantri's category list, so Pantri can adopt the ids as they are. The store order Recpy sorts by is Pantri's
(Produce, Meat & Seafood, Dairy & Eggs, Bakery, Frozen, Beverages, Snacks, Pantry, Other). If Pantri changes its
categories, the table to change is `src/lib/foods.ts` in Recpy.

Unit ids (`src/lib/units.ts`): mass `mg g kg oz lb`; volume `ml cl dl l tsp tbsp floz cup pint quart gallon`; count
`clove slice pinch dash drop handful knob sprig stalk head bulb bunch sheet fillet stick leaf rasher can jar pkg bottle carton bag box`
and `null` for a plain count. A receiver that wants a single quantity string uses `display`; one that wants numbers
uses `quantity` and `unit`.

### Example

```json
{
  "v": 1,
  "type": "recpy.shopping_list",
  "source": "recpy",
  "id": "c4b31ee6ba602e09",
  "issuedAt": 1793923200000,
  "sourceRef": "recpy:plan:mp_01",
  "title": "Week of 2026-11-02",
  "unitSystem": "metric",
  "recipes": [
    {
      "recipeId": "rc_ragu",
      "title": "Slow beef ragu with bay",
      "servings": 6
    },
    {
      "recipeId": "rc_pancakes",
      "title": "Fluffy Pancakes",
      "servings": 4
    }
  ],
  "items": [
    {
      "key": "garlic|head",
      "name": "Garlic",
      "quantity": 1,
      "unit": "head",
      "display": "1 head",
      "aisle": "Produce",
      "recipes": [
        0
      ]
    },
    {
      "key": "onion|",
      "name": "Onion",
      "quantity": 2,
      "unit": null,
      "display": "2",
      "aisle": "Produce",
      "recipes": [
        0
      ]
    },
    {
      "key": "pappardelle|mass",
      "name": "Pappardelle",
      "quantity": 500,
      "unit": "g",
      "display": "500 g",
      "aisle": "Pantry",
      "recipes": [
        0
      ],
      "shelf": "dry"
    }
  ],
  "covered": [
    {
      "name": "Olive oil",
      "reason": "staple"
    },
    {
      "name": "Salt",
      "reason": "staple"
    },
    {
      "name": "Pepper",
      "reason": "staple"
    },
    {
      "name": "Egg",
      "reason": "pantry"
    }
  ]
}
```

### Receiver rules (proposed for Pantri)

1. Validate `v`, `type`, `source`; cap strings and item count; ignore unknown fields.
2. If `id` was already imported, do nothing and say "already up to date".
3. Find the list with this `sourceRef`. None: create it, named `title`, with every item unchecked.
4. One exists: **merge, never overwrite** (a restore that overwrites a list loses the ticks).
   - An item with the same `key` keeps its checked state; its quantity and display are updated.
   - A new `key` is added unchecked.
   - A `key` that is gone is removed only if it is unchecked and was added by this `sourceRef`; a checked item stays
     (you already bought it).
   - Items the user added by hand are never touched.
5. Group by `aisle` using Pantri's own category order; `shelf` is optional extra grouping.
6. Show `optional` items after the rest, marked.
7. Reply: nothing is sent back. Recpy has a field for this (`shopping_list.handoff_id`); no screen sends the event yet.

Ticks made in Recpy's own list carry over when the plan changes and the list is regenerated (matched by `key`), see
`shopping.test.ts` and `shopping-profile-sync.test.ts`.

### Known limits

- Aisles come from a 176-entry table plus keyword fallbacks, not a store layout. Unknown foods land in `Other`; the
  user's corrections are stored (`item_aisle`) and win on the next list.
- Pantry coverage is only as good as the pantry data. A pantry item with no amount covers the whole need by default
  (`quantitylessPantryCovers`), which can hide something you have only a little of.
- Rounding up is deliberate (never short at the shop), so the list can over-buy slightly.
- English ingredient lines only.

## Event 2: `recpy.meal_cooked` (Recpy to Nibbl)

Built by `buildNibblMealEvent` from `estimateMacros` (`src/plan/macros.ts`) when a cook session finishes. Nibbl
logs the meal; the **uncertainty field is part of the contract, not decoration**.

### Shape

```ts
interface NibblMealEvent {
  v: 1
  type: 'recpy.meal_cooked'
  source: 'recpy'
  id: string                 // hash of (sourceRef, recipeId, servingsEaten, portion)
  issuedAt: number
  sourceRef: string          // 'recpy:cook:<cookSessionId>'. Nibbl dedupes on it: one log entry per cook session.
  recipeId: string
  title: string
  eatenAt: number            // epoch ms
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  servingsEaten: number      // portions, fractions allowed (0.5, 1.5)
  recipeServings: number     // the recipe's yield, for context
  perServing: Macros         // one serving of the recipe
  portion: Macros            // perServing x servingsEaten. This is what to log.
  uncertainty: {
    basis: 'declared' | 'ingredients' | 'none'
    confidence: 'good' | 'fair' | 'poor' | 'none'
    relativeError: number    // half-width of the plausible range as a fraction of kcal: 0.2 = +-20%
    kcalLow: number          // portion.kcal x (1 - relativeError)
    kcalHigh: number         // portion.kcal x (1 + relativeError)
    coverage: number         // 0..1, share of ingredient lines the estimate could price (1 for declared)
    unmatched: string[]      // lines we could not price
    notes: string[]          // plain-language caveats, safe to show
  }
  suggest: { kcal: number; kcalLow: number; kcalHigh: number; prefill: boolean }
}
interface Macros { kcal: number; proteinG: number; carbG: number; fatG: number }
```

### How the uncertainty is made

| Basis | Source | `relativeError` |
| --- | --- | --- |
| `declared` | Nutrition written on the recipe page or by the user (schema.org `nutrition`, Paprika notes). Passed through. | 0.15, or 0.30 when the declared calories disagree with 4p+4c+9f by more than 25%, and a note says so |
| `ingredients` | Summed from the food table (per-100 g figures, densities, piece weights), divided by the recipe's yield | 0.20 + 0.60 x (1 - coverage) + yield spread (for "serves 4-6": (6-4)/(6+4)) |
| `none` | Nothing could be priced | 1 |

`confidence`: `good` up to 0.20, `fair` up to 0.35, `poor` up to 0.60, otherwise `none`; and `none` whenever coverage is
under 0.5. Ranges are clamped at 100%.

What the number does not know, and says in `notes`: cooking losses and oil absorbed in the pan; "oil for frying" with no
amount (not counted); optional ingredients (not counted); the real portion size when the yield is "serves 4-6" or a guess;
lines the table cannot price (listed in `unmatched`); the accuracy of a site's own nutrition.

### Receiver rules (proposed for Nibbl)

1. Show a range or a "~", never a bare exact number: "about 720 kcal (580 to 870)".
2. Label the entry as an estimate from Recpy, with the recipe title. Offer to edit before saving.
3. If `suggest.prefill` is `false` (`confidence: 'none'`), do not pre-fill calories; open the log screen with the meal
   name and let the user type or scan. A wrong confident number is worse than an empty field.
4. Log `portion` as the central value. Keep `kcalLow`/`kcalHigh` on the entry so stats can show a band instead of a line.
5. Dedupe on `sourceRef`: a re-send with the same `id` is ignored; a different `id` with the same `sourceRef` (the user
   changed servings eaten) replaces the earlier entry.
6. Do not round macros up or down differently from the sender; protein, carbs and fat are in grams to one decimal.

### Example

```json
{
  "v": 1,
  "type": "recpy.meal_cooked",
  "source": "recpy",
  "id": "c88282edfe96bcae",
  "issuedAt": 1793930500000,
  "sourceRef": "recpy:cook:ck_01",
  "recipeId": "rc_ragu",
  "title": "Slow beef ragu with bay",
  "eatenAt": 1793930400000,
  "meal": "dinner",
  "servingsEaten": 1,
  "recipeServings": 6,
  "perServing": {
    "kcal": 722,
    "proteinG": 47.2,
    "carbG": 71.1,
    "fatG": 25.9
  },
  "portion": {
    "kcal": 722,
    "proteinG": 47.2,
    "carbG": 71.1,
    "fatG": 25.9
  },
  "uncertainty": {
    "basis": "ingredients",
    "confidence": "good",
    "relativeError": 0.2,
    "kcalLow": 578,
    "kcalHigh": 866,
    "coverage": 1,
    "unmatched": [],
    "notes": [
      "Per-100 g values are approximate and ignore cooking losses and oil absorbed in the pan."
    ]
  },
  "suggest": {
    "kcal": 722,
    "kcalLow": 578,
    "kcalHigh": 866,
    "prefill": true
  }
}
```

## Not in version 1 of these events

- **Nibbl or Pantri back to Recpy.** Recpy keeps its own `pantry_item` table so that "what can I cook with what I
  have" and the shopping list's pantry subtraction work offline. If Pantri builds stock tracking, a `pantri.stock_snapshot`
  event (items with `name`, `quantity`, `unit`, `expiresOn`) could let Recpy drop its own table. Not decided.
- **runr, Repr.** Not Recpy's events.
- **Honk.** An AI-written plan would produce the same plan entries and the same events; the AI layer would fill
  `planWeek`'s input or output and would not change these shapes. Honk is not on sale yet.

## Versioning

Additive changes (new optional fields) keep `v: 1`. Renaming or removing a field, or changing what a field means, is
`v: 2`, and the sender may send both for one release. The test file `src/plan/__tests__/handoff.test.ts` is the executable
spec of the shapes above; if it changes, this document changes with it.
