// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Dev-only check screen for the timer service: starts a 90 s timer on a throwaway recipe-less card so
 * the foreground service, the card and the ring can be checked on an emulator. Only development builds show it: in a
 * release build the route redirects to the home screen, and no screen links here.
 */
import { useState } from 'react'
import { Redirect } from 'expo-router'
import { Platform } from 'react-native'
import { Body, Label, Pill, Screen } from '@goose/ui-native'
import { TimerAlerts } from '@/features/timers/TimerAlerts'
import type { TimerCard } from '@/features/timers/timerTypes'

const DURATION_SEC = 90

export default function DevTimer() {
  if (!__DEV__) return <Redirect href="/" />
  return <TimerCheck />
}

function TimerCheck() {
  const [log, setLog] = useState<string[]>([])
  const say = (line: string) => setLog((l) => [`${new Date().toLocaleTimeString()} ${line}`, ...l].slice(0, 12))
  const start = async () => {
    const granted = await TimerAlerts.ensurePermission()
    const now = Date.now()
    const card: TimerCard = {
      timerId: `dev-check-${now}`, recipeId: 'dev-check', recipeTitle: 'Timer check', label: 'Simmer', line: 'Step 4 of 7 · then stir in the spinach',
      then: 'Stir in the spinach', status: 'running', endsAtMs: now + DURATION_SEC * 1000, remainingSec: DURATION_SEC, durationSec: DURATION_SEC,
    }
    TimerAlerts.sync([card], now)
    say(`started ${DURATION_SEC} s, ends ${new Date(card.endsAtMs!).toLocaleTimeString()}, notifications ${granted ? 'allowed' : 'not allowed'} (${Platform.OS})`)
  }
  return (
    <Screen scroll>
      <Label>Timer check</Label>
      <Body tone="ink2" style={{ marginTop: 8, marginBottom: 16 }}>
        Starts a 90 s timer in the service. Send the app home, turn the screen off, force Doze, read logcat tag RecpyTimer.
      </Body>
      <Pill label="Start 90 s timer" onPress={() => void start()} />
      <Pill label="Stop all" style={{ marginTop: 12 }} onPress={() => { TimerAlerts.sync([], Date.now()); say('stopped') }} />
      {log.map((l, i) => (
        <Body key={i} size="secondary" tone="ink3" style={{ marginTop: 8 }}>
          {l}
        </Body>
      ))}
    </Screen>
  )
}
