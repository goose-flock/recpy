// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** A clock that ticks: `now` in epoch ms, refreshed every `ms` while `enabled`, and at once when the app comes back. */
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { now as nowMs } from '../shared/clock'

export function useNow(enabled: boolean, ms = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  // `now` is frozen while disabled: refresh it in the very render where `enabled` turns on, so a timer that has just
  // started never shows the stale mount time (RN timers pause behind a permission dialog, so a setTimeout(0) is not enough)
  const [wasEnabled, setWasEnabled] = useState(enabled)
  if (enabled !== wasEnabled) {
    setWasEnabled(enabled)
    if (enabled) setNow(nowMs())
  }
  useEffect(() => {
    if (!enabled) return
    const first = setTimeout(() => setNow(Date.now()), 0)
    const t = setInterval(() => setNow(Date.now()), ms)
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setNow(Date.now()))
    return () => {
      clearTimeout(first)
      clearInterval(t)
      sub.remove()
    }
  }, [enabled, ms])
  return now
}
