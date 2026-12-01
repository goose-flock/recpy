# Licences

This page lists everything in this repository with its source and licence. The short version:

- **Code:** GNU AGPL version 3 only (`AGPL-3.0-only`), with an [additional permission](../ADDITIONAL-PERMISSION.md) for Google Play client libraries.
- **Data:** the food table is part of the source code; Recpy bundles no other data set.
- **Fonts:** SIL Open Font License 1.1.
- **Names, icons and brand art:** not licensed, except the permissions in [TRADEMARKS.md](https://github.com/goose-flock/.github/blob/main/TRADEMARKS.md).
- **Documentation** (`README.md` and the Markdown files under `docs/`; not comments in source files): CC BY 4.0, except the names, the Goose Flock logo, app icons, splash art and screenshots showing them, which are not licensed (TRADEMARKS.md).

Copyright (C) 2026 Goose Data SRL, unless a row below says otherwise.

## Code

| What | Source | Licence |
|---|---|---|
| This app's source code | Goose Data SRL | [AGPL-3.0-only](../LICENSE) with the [Google Play additional permission](../ADDITIONAL-PERMISSION.md) |
| Shared Goose Flock packages (vendored in `vendor/goose/`) | Goose Data SRL (goose-ui-native, goose-tokens, goose-data-core, goose-app-icons). Source: https://github.com/goose-flock/packages | Apache-2.0, except the Goose Flock logo in `@goose/ui-native`, see its NOTICE |
| npm dependencies | see `package.json` and `package-lock.json` | each package's own licence |

## Data

| What | Source | Licence |
|---|---|---|
| Food table (`src/lib/foods.ts`): rounded, approximate per-100 g figures, densities and piece weights | Goose Data SRL; the figures are in the range published by [USDA FoodData Central](https://fdc.nal.usda.gov) (public domain in the United States) and by the UK Composition of Foods Integrated Dataset (CoFID). Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) | Part of the source code: [AGPL-3.0-only](../LICENSE) with the additional permission |

Test fixtures (`src/import/fixtures/`, test files under `__tests__/`) are recipes and captions written for the tests. None is copied from a website, a book or a dataset, and the `.example` addresses and names in them are made up.

## Fonts

| What | Source | Licence |
|---|---|---|
| Archivo (font files `assets/fonts/*.ttf` inside the vendored `@goose/ui-native` package, `vendor/goose/goose-ui-native-*.tgz`) | [Omnibus-Type/Archivo](https://github.com/Omnibus-Type/Archivo), Copyright 2020 The Archivo Project Authors | SIL Open Font License 1.1 (text in `assets/fonts/OFL.txt` inside the same package) |

## Icons and brand

| What | Source | Licence |
|---|---|---|
| App name, the Goose Flock logo, app icon, splash and launch art (`assets/icons/`, `assets/images/`) | Goose Data SRL | All rights reserved, except the permissions in [TRADEMARKS.md](https://github.com/goose-flock/.github/blob/main/TRADEMARKS.md) |

Forks must replace the app icon, the splash art and the Goose Flock logo, and use their own name and package id.

## Documentation

| What | Source | Licence |
|---|---|---|
| `README.md` and the Markdown files under `docs/` (not comments in source files) | Goose Data SRL | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), except the names, the Goose Flock logo, app icons, splash art and screenshots showing them, which are not licensed ([TRADEMARKS.md](https://github.com/goose-flock/.github/blob/main/TRADEMARKS.md)) |
