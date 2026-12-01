# Flock events leaving Recpy

Status: Recpy sends two events: `pantri.add_items` from the week sheet to Pantri, and `recpy.meal_cooked` from the
finish screen's "Log in Nibbl" pill to Nibbl (shown only when Nibbl is installed). Both contracts live in `@goose/flock-events` (vendored in
`vendor/goose/`); this repo holds no copy of them. If this document and the kit disagree, the kit wins.

## Principles

1. **No cross-app API calls and no account.** An event is a plain JSON document handed to the other app on the same
   phone through `@goose/flock-link`. It works offline and signed out. Nothing leaves the phone.
2. **Versioned.** The envelope has `v: 1` and a `type`. An apply also carries `av`, the version of its input. A
   receiver ignores a version it does not know.
3. **Idempotent.** `id` is a hash of the content, not of the send time. The same week sent twice has the same id.
4. **Untrusted input.** The receiver validates every field as if a user had typed it.
5. **One size limit.** `MAX_EVENT_BYTES` (64 KB) for any event. `fitsEvent` checks it.
6. **The sender does the thinking, the receiver does the storing.** Recpy has already merged, scaled and grouped.

## Transport

`@goose/flock-link`: `send(package, json)` answers `delivered`, `not_installed` or `rejected`. Recpy's plugin config
allows one target, `eu.gooseapps.flock.pantri` (`sendTo` in `app.json`). `src/flock/link.native.ts` is the Android
side; `src/flock/link.ts` is the web and test stub, which says Pantri is not installed. The module is native, so the
next APK build runs prebuild. Pantri asks the person once to accept Recpy (the apps share the public debug key for now).

## `pantri.add_items` (Recpy to Pantri)

Sent from the week sheet. When Pantri is installed and the "To your shopping list" slab has lines, a pill "Send to
Pantri" shows under "Fill the empty days". States: Sending..., Sent to Pantri (until the plan or the slab changes),
"Pantri did not take the list. Open Pantri once, then try again.", and "Too many items to send at once (over 200).".
The slab itself still shares plain text.

Built by `buildPantriAddItems` (`src/flock/pantri.ts`) with the kit's `buildActionApply`; sent by `sendWeekToPantri`
(`src/flock/send.ts`). It uses `shoppingForDays` with the slab's days, so Pantri gets the same lines the slab counts.

| Field | Value |
| --- | --- |
| `listId` | `null`: Pantri puts the lines on the list it shows now |
| `title` | `Week of 16 Nov`; Pantri shows each line as "for Week of 16 Nov" |
| `sourceRef` | `recpy:plan:<planId>` |
| `subtractStock` | `false` |
| `items[].name` | display name, at most 120 characters |
| `items[].qty`, `unit` | amount and canonical unit from the projection; `null` for no amount or a plain count |
| `items[].note` | the line's notes joined with `; `, plus `approximate` for merged units; at most 300 characters |
| `items[].optional` | `true` only when set |
| `items[].aisle` | Pantri's aisle key (below) |

More than 200 lines is not sent (`too-many`); the person sees the line above.

### Why `subtractStock` is false

Recpy already took its own pantry off the lines (see `projectShoppingList`). If Pantri took its stock off again, the
same flour could be subtracted twice and you would come home short. Which app should own "what is in the cupboard" is
an open owner question.

### Re-send

The event id is the same for the same content, so an unchanged re-send is a duplicate and Pantri does nothing. A
changed week has a new id but the same `sourceRef`: Pantri merges only into open lines that this plan added before,
keeping the larger amount. Lines the person typed by hand are never touched.

### Aisle map (`src/flock/aisles.ts`)

| Recpy aisle | Pantri key |
| --- | --- |
| Produce | `produce` |
| Dairy & Eggs | `dairy_eggs` |
| Meat & Seafood | `meat_seafood` |
| Frozen | `frozen` |
| Bakery | `bakery` |
| Beverages | `beverages` |
| Snacks | `snacks` |
| Other | `other` |
| Pantry | `pantry`, except shelf `spices` or `sauces` gives `spices_sauces`, and shelf `baking` gives `baking` |

## `recpy.meal_cooked` (Recpy to Nibbl)

Built by `buildMealCooked` (`src/plan/handoff.ts`) from `estimateMacros` (`src/plan/macros.ts`); `nibblEventForSession`
makes it for a finished cook session. The type is the kit's `MealCookedEvent`, checked by `validateMealCooked`.
The finish screen's "Log in Nibbl" pill sends it (`src/flock/nibbl.ts`), one serving per cook session. For the link to
work, `app.json` must list Nibbl in the flock-link plugin's `sendTo` next to Pantri: that is what puts Nibbl in the
manifest's `<queries>` (so `isInstalled` can see it) and adds `uses-permission` for Nibbl's `FLOCK_LINK` permission.
Nibbl has Recpy in its accept list. The **uncertainty field is part of the
contract, not decoration**: `sourceRef` is `recpy:cook:<cookSessionId>`, `portion` is what to log, and
`uncertainty` carries the range. See the kit README for the full shape.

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

### Receiver rules (Nibbl)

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

## Not built

- **A `meal_cooked` sender.** Waits for the owner's yes.
- **Pantri back to Recpy.** Recpy keeps its own `pantry_item` table so that "what can I cook with what I have" and the
  pantry subtraction work offline. A stock snapshot from Pantri is not decided.
- **Honk.** An AI-written plan would fill the same plan entries and send the same events.

## Versioning

An added optional field keeps the version. Renaming, removing or re-meaning a field raises it, in the kit. The tests
under `src/flock/__tests__/` and `src/plan/__tests__/handoff.test.ts` are the executable spec of what Recpy builds.
