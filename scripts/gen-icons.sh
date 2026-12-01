#!/bin/bash
# Regenerates the splash art (assets/images/splash-icon.png) from the cutout foreground layer (a transparent 1024 px layer,
# scaled to 768 px; expo-splash-screen shows it at 200 dp on black, see app.json). Needs ImageMagick. Usage: npm run gen:icons
# The launcher icons are not made here: they are the three icon sets in assets/icons/<set>/ (clay, cutout,
# monogram), turned into mipmaps and activity-aliases at prebuild by @goose/app-icons (see app.json).
set -euo pipefail
cd "$(dirname "$0")/.."
magick assets/icons/cutout/foreground.png -resize 768x768 assets/images/splash-icon.png
ls -la assets/images
