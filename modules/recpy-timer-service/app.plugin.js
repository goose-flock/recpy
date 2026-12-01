// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

// Config plugin for the timer service: puts the permissions it needs in the app manifest (the service itself and its
// special-use declaration come from the module's own manifest). No exact-alarm permission.
const { withAndroidManifest } = require('expo/config-plugins')

const PERMISSIONS = [
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
]

module.exports = function withRecpyTimerService(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    const have = new Set((manifest['uses-permission'] ?? []).map((p) => p.$['android:name']))
    manifest['uses-permission'] = manifest['uses-permission'] ?? []
    for (const name of PERMISSIONS) if (!have.has(name)) manifest['uses-permission'].push({ $: { 'android:name': name } })
    return cfg
  })
}
