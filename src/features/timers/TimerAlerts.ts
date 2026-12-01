// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Timer cards, lock screen and ring: the thin native backend behind `TimerAlertsApi`. Everything
 * about which cards to show lives in `alertsCore.ts`; this file only passes them to `modules/recpy-timer-service`
 * (Android) and asks for the notification permission. Where the module is missing (a build without it) every call is a
 * no-op, so Cook still works with in-app timers.
 */
import { PermissionsAndroid, Platform } from 'react-native'
import { nativeTimerService, type NativeTimerAction } from '../../../modules/recpy-timer-service'
import type { TimerAction, TimerAlertsApi } from './timerTypes'

const KINDS = new Set(['minus1', 'plus1', 'done'])

function toAction(a: Partial<NativeTimerAction> | null | undefined): TimerAction | null {
  if (!a || typeof a.timerId !== 'string' || typeof a.at !== 'number' || !a.kind || !KINDS.has(a.kind)) return null
  return { timerId: a.timerId, kind: a.kind, at: a.at }
}

export const TimerAlerts: TimerAlertsApi = {
  sync(cards) {
    if (!nativeTimerService || Platform.OS !== 'android') return
    try {
      if (cards.length === 0) nativeTimerService.stopAll()
      else nativeTimerService.sync(JSON.stringify(cards))
    } catch {
      // a card that fails never blocks the timer itself
    }
  },

  async drainActions() {
    if (!nativeTimerService || Platform.OS !== 'android') return []
    try {
      const parsed: unknown = JSON.parse(nativeTimerService.drainActions() || '[]')
      return Array.isArray(parsed) ? parsed.map(toAction).filter((a): a is TimerAction => a !== null) : []
    } catch {
      return []
    }
  },

  onAction(cb) {
    if (!nativeTimerService || Platform.OS !== 'android') return () => {}
    const sub = nativeTimerService.addListener('onAction', (a) => {
      const action = toAction(a)
      if (action) cb(action)
    })
    return () => sub.remove()
  },

  async ensurePermission() {
    if (Platform.OS !== 'android') return true
    // before Android 13 notifications are allowed by default
    if (typeof Platform.Version === 'number' && Platform.Version < 33) return true
    try {
      const perm = 'android.permission.POST_NOTIFICATIONS' as const
      if (await PermissionsAndroid.check(perm)) return true
      return (await PermissionsAndroid.request(perm)) === PermissionsAndroid.RESULTS.GRANTED
    } catch {
      return false
    }
  },
}

export type { TimerCard, TimerAction, TimerAlertsApi } from './timerTypes'
