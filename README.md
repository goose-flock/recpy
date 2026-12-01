# Recpy

Recpy is the recipe app of The Goose Flock, for Android. You can import a recipe from a web page, from a caption pasted
from a video post, or from a Paprika file, or type your own. Recpy then helps you decide what to cook tonight, plan
the week, build a shopping list you can share to any app from the share sheet, and cook with one step per screen and
timers that keep running when the app is closed. It runs on the phone, works offline once a recipe is saved and is
free. Honk, the hosted AI feature of the Goose Flock, is not on sale yet and Recpy does not use it.

## Status

In development. Android first. Package `eu.gooseapps.flock.recpy`. Official builds: not published yet.

## Build from source

Requirements: Node.js 22.18 or newer (the tests use `node:sqlite`), npm, and for Android builds a JDK and the Android SDK.

```sh
npm ci
npx expo run:android      # debug build on a connected device or emulator
npm test                  # unit tests (vitest)
npm run typecheck
npm run lint
```

`npm run build:apk` builds a standalone test APK. It reads `JAVA_HOME` and `ANDROID_HOME` from the environment and is
signed with the debug keystore, so it is not a release build. `versionCode` is a manual integer in `app.json`.
`scripts/smoke-android.sh` runs a headless emulator check of the share-in path; its header says which AVD and which APK
(`ARCHS=x86_64 npm run build:apk`) it needs.

`npx expo export --platform web` is an integration check: every native module sits behind a seam with a `.web` file or an
"On Android" stub, and `src/features/shared/__tests__/nativeImports.test.ts` keeps those seams honest.

## Layout

`src/app` holds the screens (Expo Router), `src/features` the feature code (Add, Cook, Edit, Recipe, Recipes, Tonight,
Week, You, timers, files), `src/data` the SQLite data layer, `src/import` the importers and the Paprika export,
`src/plan` the planner, shopping list and events, `src/cook` timer maths and `src/lib` units, fractions and the food
table. `modules/` has two local native modules (`recpy-share-in` receives text and links shared into Recpy,
`recpy-timer-service` rings cooking timers while the app is closed), `vendor/` the Goose Flock packages Recpy depends on,
`assets/` the icons and splash art and `scripts/` the build tools.

More in `docs/`: [data layer](docs/README-data.md), [data model](docs/data-model.md),
[events Recpy sends to Pantri (and the Nibbl one it can build)](docs/flock-events.md) and [network calls](docs/api.md).

## Privacy

Your recipes, plans, notes and settings stay on the phone, in a local database. Recpy has no account and no analytics,
and backups to Google are switched off for the app. What leaves the phone:

- **Importing from a link.** Recpy asks the site for that page, so the site sees the request, including your IP address.
  If the page has a picture, Recpy asks the site hosting the picture for it, then keeps a copy on the phone.
- **Importing a Paprika file.** If a recipe has a picture address but no embedded photo, Recpy asks that site for the
  picture.
- **Open the page.** Some pages cannot be read without a browser. Recpy then opens the page in an in-app browser; the
  site sees it like any visit and may set cookies there.
- **Sharing.** The shopping list, a recipe file or a Paprika export goes only where you send it from the share sheet.

Recpy contacts no Goose Flock server. Any hosted AI feature would need Honk, which is not on sale yet. Recpy does not
ask for the camera, microphone, location or photo-library permissions; a picture of your own is chosen in the system
photo picker.

## Contributing

See the [contributing guide](https://github.com/goose-flock/.github/blob/main/CONTRIBUTING.md). Contributions are accepted under a [contributor licence agreement](https://github.com/goose-flock/.github/blob/main/CLA.md).

## Licence

Recpy is free software, licensed under the [GNU Affero General Public License version 3 only](LICENSE) (`AGPL-3.0-only`). Copyright (C) 2026 Goose Data SRL.

An [additional permission](ADDITIONAL-PERMISSION.md) allows the app to be combined with Google Play client libraries, such as the Play Billing Library; you may remove it from copies you distribute.

The name Recpy, The Goose Flock name, the Goose Flock logo and the app icon belong to Goose Data SRL and are not covered by the licence: forks must use their own name, icon and package id ([TRADEMARKS.md](https://github.com/goose-flock/.github/blob/main/TRADEMARKS.md)).

Data files, fonts and third-party material have their own licences, and the documentation is CC BY 4.0 except the names, the Goose Flock logo, app icons, splash art and screenshots showing them, which are not licensed (TRADEMARKS.md): see [docs/licences.md](docs/licences.md).

Self-built and forked builds: community support only.
