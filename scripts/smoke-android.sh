#!/usr/bin/env bash
# Headless emulator smoke for the share-in path.
#
#   scripts/smoke-android.sh [path/to/app-test.apk]
#
# What it does, on an Android emulator (AVD) with no window; it never touches a real device:
#   1. boots the emulator headless, installs the APK
#   2. serves src/import/fixtures/1-wprm-yoast-graph.html from this machine, shares its link into Recpy
#      (ACTION_SEND text/plain) and checks with `uiautomator dump` that Add's preview shows the fixture's title
#   3. shares the gnocchi caption as text and checks the preview shows "Crispy gnocchi with burrata"
#
# Needs:
#   - an AVD named by RECPY_SMOKE_AVD (default recpy-test), for example:
#       avdmanager create avd -n recpy-test -k "system-images;android-34;google_apis;x86_64"
#   - an APK built for the emulator's ABI: ARCHS=x86_64 npm run build:apk
#
# Exit 0 = both previews showed their titles. Exit 1 = a check failed.
# DISPLAY and WAYLAND_DISPLAY are unset here on purpose: the emulator runs with -no-window.
set -euo pipefail

unset DISPLAY WAYLAND_DISPLAY
cd "$(dirname "$0")/.."

APK="${1:-android/app-test.apk}"
AVD="${RECPY_SMOKE_AVD:-recpy-test}"
PORT="${RECPY_SMOKE_PORT:-8765}"
SERIAL="emulator-5554"
PKG="eu.gooseapps.flock.recpy"
ADB=(adb -s "$SERIAL")
WORK="$(mktemp -d)"
EMU_PID=""
HTTP_PID=""

cleanup() {
  [[ -n "$HTTP_PID" ]] && kill "$HTTP_PID" 2>/dev/null || true
  "${ADB[@]}" emu kill >/dev/null 2>&1 || true
  [[ -n "$EMU_PID" ]] && kill "$EMU_PID" 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

die() { echo "smoke: $*" >&2; exit 1; }

[[ -f "$APK" ]] || die "no APK at $APK (build one first: npm run build:apk)"
command -v emulator >/dev/null || die "emulator is not on PATH"
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
[[ -d "$ANDROID_AVD_HOME/$AVD.avd" ]] || die "AVD $AVD not found in $ANDROID_AVD_HOME"

# serve the fixture page from the host (the emulator reaches the host at 10.0.2.2)
cp src/import/fixtures/1-wprm-yoast-graph.html "$WORK/1.html"
(cd "$WORK" && python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1) &
HTTP_PID=$!

echo "smoke: booting $AVD headless"
emulator -avd "$AVD" -no-window -no-audio -no-boot-anim -no-snapshot-save -gpu swiftshader_indirect >"$WORK/emulator.log" 2>&1 &
EMU_PID=$!
"${ADB[@]}" wait-for-device
for _ in $(seq 1 120); do
  [[ "$("${ADB[@]}" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == "1" ]] && break
  sleep 2
done
[[ "$("${ADB[@]}" shell getprop sys.boot_completed | tr -d '\r')" == "1" ]] || die "the emulator did not boot"

"${ADB[@]}" install -r "$APK" >/dev/null || die "install failed"

# does the screen's text contain $1 within ~40 s? (uiautomator dump, text and content-desc attributes)
screen_has() {
  local want="$1"
  for _ in $(seq 1 20); do
    "${ADB[@]}" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true
    if "${ADB[@]}" shell cat /sdcard/ui.xml 2>/dev/null | grep -qF "$want"; then return 0; fi
    sleep 2
  done
  return 1
}

# Share the text in a file on the host as ACTION_SEND text/plain (EXTRA_TEXT). The text is pushed to the device and read
# there with a command substitution, so its line breaks survive the trip through `adb shell`.
share_file() {
  "${ADB[@]}" push "$1" /sdcard/recpy-share.txt >/dev/null
  "${ADB[@]}" shell am force-stop "$PKG" >/dev/null 2>&1 || true
  "${ADB[@]}" shell 'am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "$(cat /sdcard/recpy-share.txt)" -n '"$PKG"'/.MainActivity' >/dev/null
}

TITLE="Lemon Herb Chicken with Peas"

echo "smoke: sharing a link, expecting \"$TITLE\""
printf '%s' "http://10.0.2.2:$PORT/1.html" > "$WORK/link.txt"
share_file "$WORK/link.txt"
screen_has "$TITLE" || die "the link preview did not show \"$TITLE\""

echo "smoke: sharing the gnocchi caption, expecting \"Crispy gnocchi with burrata\""
share_file src/import/fixtures/captions/1-gnocchi.txt
screen_has "Crispy gnocchi with burrata" || die "the caption preview did not show its title"

echo "smoke: ok"
