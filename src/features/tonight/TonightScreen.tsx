// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Tonight: decide what to cook now and start. The container reads `loadTonight` whenever the tab
 * is focused (and when a timer changed behind its back), keeps one clock for the live timer, and picks the state.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { Body, Label, Mark, Screen, useTheme } from '@goose/ui-native'
import { useRepos } from '@/app/_db'
import { today as todayOf } from '@/features/shared/clock'
import { routes } from '@/features/shared/nav'
import { liveTimers } from '@/features/cook/cookModel'
import { useNow } from '@/features/cook/useNow'
import { HeaderAction } from '@/features/cook/ui'
import { acknowledgedTimers, onTimersChanged, syncTimerAlerts } from '@/features/timers/service'
import { loadTonight, selectPick, type TonightData } from './tonight'
import { TonightCooking } from './TonightCooking'
import { TonightFirstRun } from './TonightFirstRun'
import { TonightAllExcluded } from './TonightAllExcluded'
import { TonightNormal } from './TonightNormal'
import { StopSessionSheet } from './StopSessionSheet'
import { useUseUp } from './useUseUp'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Fri 20 Nov" (the Label draws it in caps). */
export function dateLabel(at: number): string {
  const d = new Date(at)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

export function TonightScreen() {
  const repos = useRepos()
  const router = useRouter()
  const { palette } = useTheme()
  const [data, setData] = useState<TonightData | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [stop, setStop] = useState<{ sessionId: string; title: string } | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await loadTonight(repos, { today: todayOf(), now: Date.now() }))
      setFailed(null)
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e))
    }
  }, [repos])

  useFocusEffect(
    useCallback(() => {
      void load()
      return onTimersChanged(() => void load())
    }, [load]),
  )

  // one clock a second while a timer of the open session shows a countdown
  const hasLive = data?.state === 'cooking' && data.cooking.timers.some((t) => t.status === 'running')
  const now = useNow(true, hasLive ? 1000 : 60_000)
  const live = useMemo(() => (data?.state === 'cooking' ? liveTimers(data.cooking.timers, now, acknowledgedTimers()) : []), [data, now])
  // a timer ran out while the screen was up: write it down, let the cards catch up
  useEffect(() => {
    if (!hasLive) return
    if (live.some((t) => t.status === 'done')) {
      void repos.cook.expireDue(now).then(() => syncTimerAlerts(repos, now)).then(() => load())
    }
  }, [hasLive, live, now, repos, load])

  const useUp = useUseUp(repos, data?.state === 'normal' ? data.useUp : [], load)

  const stopSession = useCallback(async () => {
    if (!stop) return
    const id = stop.sessionId
    setStop(null)
    await repos.cook.abandon(id)
    await syncTimerAlerts(repos)
    await load()
  }, [stop, repos, load])

  const header = (showWeek: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Mark size={16} color={palette.ink} />
        <Label tone="ink">{dateLabel(now)}</Label>
      </View>
      {showWeek ? <HeaderAction label="Week ›" accessibilityLabel="Week" onPress={() => router.push(routes.week())} /> : null}
    </View>
  )

  if (failed) {
    return (
      <Screen>
        {header(false)}
        <Body size="title" style={{ marginTop: 24 }}>Couldn&apos;t read your recipes. Restart Recpy.</Body>
        <Body size="secondary" tone="ink3" selectable style={{ marginTop: 8 }}>{failed}</Body>
      </Screen>
    )
  }
  if (!data) return <Screen>{header(false)}</Screen>

  const modals = (
    <>
      <StopSessionSheet visible={!!stop} title={stop?.title ?? ''} onKeep={() => setStop(null)} onStop={() => void stopSession()} />
      {useUp.sheet}
    </>
  )

  let body: ReactNode
  if (data.state === 'first-run') body = <TonightFirstRun header={header(false)} modals={modals} />
  else if (data.state === 'cooking') {
    const { cooking } = data
    body = <TonightCooking header={header(true)} modals={modals} cooking={cooking} live={live} onStop={() => setStop({ sessionId: cooking.session.id, title: cooking.title })} />
  } else if (data.state === 'all-excluded') body = <TonightAllExcluded header={header(true)} modals={modals} />
  else {
    body = (
      <TonightNormal
        header={header(true)}
        modals={modals}
        data={data}
        useUp={useUp}
        onSelect={(id) => setData(selectPick(data, id))}
        onStopStale={() => data.stale && setStop(data.stale)}
      />
    )
  }
  return <>{body}</>
}
