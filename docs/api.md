# Network calls

The network calls Recpy makes, derived from the code in `src/`. Recpy is local-first: everything except these calls works
offline, and none is needed to cook, plan or edit a recipe. Recpy has no server of its own and contacts no Goose Flock
service. Every address below is chosen by the person using the app.

| What | Base URL | Used for | Code |
|---|---|---|---|
| The recipe page | the link the person pastes or shares into Recpy | reading a recipe from a web page | `src/features/add/fetchPage.ts` |
| A recipe picture | the picture address named in that page's recipe data | saving a copy of the recipe's picture on the phone | `src/features/files/images.ts` |
| The page in a WebView | the same link | "Open the page", for pages that cannot be read without a browser | `src/features/add/PageWebView.tsx` |
| The source link | the address stored with an imported recipe | "Open in the browser", handed to the system | `src/features/recipe/RecipeScreen.tsx` |

## The recipe page

`GET <link>` with `redirect: follow`. Headers: a browser-like `User-Agent` ending in `Recpy/2`, `Accept` for HTML, and
`Accept-Language: en`. No body and no account.

- The reply must be `text/html` or `application/xhtml+xml`, at most 5 MB, within 15 seconds. Anything else is reported
  as blocked, not a page, too large, timed out or offline.
- The page is read on the phone for schema.org recipe data (JSON-LD or microdata). Nothing is sent anywhere else.
- Text pasted from a caption is read on the phone with no request. A Paprika file is read on the phone too; only a
  recipe that has a picture address but no embedded photo causes one request, for the picture (see below).

## The recipe picture

`GET <picture address>`. Images only (JPEG, PNG, WebP or GIF), at most 3 MB, within 15 seconds. The saved copy lives in the
app's private folder; a remote picture address is never stored or drawn, so a recipe does not call the site again.

## Open the page

A WebView loads the link as a browser would, so cookies, scripts and requests of that site run inside it. When the person
taps Import, Recpy reads the page's HTML from the WebView and goes on as above.

## Sharing out

The shopping list, a recipe's text and the Paprika export leave the app only through the system share sheet, to the app
the person picks. `docs/flock-events.md` describes the events Recpy can hand to Pantri and Nibbl on the same phone; they
are not network calls.
