// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Tonight while a cook session is open: the dish, the step eggs, the
 * live clock of a running timer, what is now and what comes next, and a slab that continues.
 */
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Egg, Figure, Label, Screen, Slab, useTheme } from '@goose/ui-native'
import { formatClock } from '@/cook/timers'
import { routes } from '@/features/shared/nav'
import { continueSlab, eggStates, headlineTimer, type LiveTimer } from '@/features/cook/cookModel'
import { DishTitle, Hairline, LinkRow } from '@/features/cook/ui'
import type { CookingNow } from './tonight'

const STATUS_WORD: Record<LiveTimer['status'], string> = { running: 'running', paused: 'paused', done: 'done' }

export function TonightCooking({ header, modals, cooking, live, onStop }: { header: ReactNode; modals: ReactNode; cooking: CookingNow; live: readonly LiveTimer[]; onStop: () => void }) {
  const router = useRouter()
  const { palette, accentText } = useTheme()
  const { session, title, stepCount } = cooking
  const eggs = eggStates(session)
  const timer = headlineTimer(live)
  const slab = continueSlab(session, title)
  const where = session.phase === 'prep' || stepCount === 0 ? 'Prep' : `Step ${session.currentStep + 1} of ${stepCount}`
  const clockColor = timer?.status === 'running' ? accentText : timer?.status === 'paused' ? palette.ink2 : palette.ink

  return (
    <Screen
      scroll
      footer={<Slab inset={false} label={slab.label} figure={{ value: slab.value }} steps={[44, 28]} onPress={() => router.push(routes.cook(cooking.recipeId, session.entryId ? { entryId: session.entryId, servings: session.servings } : { servings: session.servings }))} />}
    >
      {header}
      <View style={{ marginTop: 32 }}>
        <Label>Cooking now</Label>
        <DishTitle title={title} style={{ marginTop: 16 }} />
        <View style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 }}>
          {eggs ? (
            <View style={{ flexDirection: 'row', gap: 6 }} accessible accessibilityLabel={where}>
              {eggs.map((state, i) => (
                <Egg key={i} state={state} size={22} label={null} color={state === 'now' ? palette.ink : undefined} />
              ))}
            </View>
          ) : null}
          <Label style={{ marginLeft: eggs ? 6 : 0 }}>{where}</Label>
        </View>
      </View>

      <Hairline style={{ marginTop: 20 }} />
      {timer ? (
        <View style={{ paddingVertical: 20 }} accessible accessibilityLabel={`${timer.label}, ${STATUS_WORD[timer.status]}, ${formatClock(timer.remaining)}`}>
          <Label>{`${timer.label} · ${STATUS_WORD[timer.status]}`}</Label>
          <Figure value={formatClock(timer.remaining)} size="current" color={clockColor} weight="light" fit style={{ marginTop: 12 }} />
        </View>
      ) : null}
      {timer ? <Hairline /> : null}

      {cooking.now ? (
        <View style={{ paddingVertical: 16 }}>
          <Label>Now</Label>
          <Body style={{ marginTop: 8 }}>{cooking.now}</Body>
        </View>
      ) : null}
      {cooking.now && cooking.next ? <Hairline /> : null}
      {cooking.next ? (
        <View style={{ paddingVertical: 16 }}>
          <Label>{cooking.now ? 'Then' : 'First'}</Label>
          <Body style={{ marginTop: 8 }}>{cooking.next}</Body>
        </View>
      ) : null}

      <View style={{ marginTop: 24 }}>
        <LinkRow label="Stop cooking" onPress={onStop} tone="ink3" />
      </View>
      {modals}
    </Screen>
  )
}
