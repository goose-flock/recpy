// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The timer takes over the screen: a 168 violet clock, a line that drains, the step in full,
 * and three 56 px pills. Tapping the step line goes back to the step view.
 */
import { Pressable, ScrollView, View } from 'react-native'
import { gutter } from '@goose/tokens'
import { Body, DrainLine, Figure, Label, LiveDot, Pill, useTheme } from '@goose/ui-native'
import { formatClock } from '@/cook/timers'
import { HeaderAction } from './ui'
import { TimerStrip } from './TimerStrip'
import type { LiveTimer } from './cookModel'

function ActionPill({ label, onPress, disabled, accessibilityLabel }: { label: string; onPress: () => void; disabled?: boolean; accessibilityLabel?: string }) {
  return (
    <View style={{ opacity: disabled ? 0.35 : 1 }} pointerEvents={disabled ? 'none' : 'auto'} accessibilityState={{ disabled: !!disabled }}>
      <Pill label={label} height={56} onPress={onPress} accessibilityLabel={accessibilityLabel} />
    </View>
  )
}

export interface TakeoverProps {
  timer: LiveTimer
  /** "Step 4 of 7" and the step's text in full, for the line under the drain. */
  stepLine: string
  /** The step's section, for the label: "Simmer · Curry". */
  section: string | null
  /** The other live timers, shown as the strip under the header. */
  others: readonly LiveTimer[]
  onOpenTimer: (id: string) => void
  deniedLine: boolean
  onMenu: () => void
  onBackToStep: () => void
  onMinus: () => void
  onPlus: () => void
  onDoneEarly: () => void
  onDismiss: () => void
}

export function TimerTakeover(p: TakeoverProps) {
  const { palette, accentText } = useTheme()
  const done = p.timer.status === 'done'
  const paused = p.timer.status === 'paused'
  const clock = formatClock(p.timer.remaining)
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 24 }}>
        <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {!done ? <LiveDot label={null} /> : null}
            <Label tone="ink">{`${p.timer.label}${p.section ? ` · ${p.section}` : ''}${done ? ' · done' : paused ? ' · paused' : ''}`}</Label>
          </View>
          <HeaderAction label="Menu" tone="ink3" onPress={p.onMenu} />
        </View>

        {p.others.length ? <TimerStrip timers={p.others} onOpen={p.onOpenTimer} /> : null}

        <View style={{ marginTop: p.others.length ? 24 : 48 }} accessible accessibilityLabel={done ? `${p.timer.label}, done` : `${p.timer.label}, ${clock} left`} accessibilityLiveRegion="none">
          <Figure value={clock} size="clock" weight="light" fit steps={[168, 132, 104]} color={done ? palette.ink : paused ? palette.ink2 : accentText} />
        </View>
        <View style={{ marginTop: 20 }}>
          <DrainLine seconds={done ? 0 : p.timer.remaining} total={Math.max(1, p.timer.durationSec)} />
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel="Back to the step" onPress={p.onBackToStep} style={{ marginTop: 16, minHeight: 44 }}>
          <Body tone="ink2">{p.stepLine}</Body>
        </Pressable>

        <View style={{ marginTop: 28, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {done ? (
            <>
              <ActionPill label="+1 min" onPress={p.onPlus} accessibilityLabel="Add one minute" />
              <ActionPill label="Dismiss" onPress={p.onDismiss} />
            </>
          ) : (
            <>
              <ActionPill label="−1 min" onPress={p.onMinus} disabled={p.timer.remaining <= 60} accessibilityLabel="Take off one minute" />
              <ActionPill label="+1 min" onPress={p.onPlus} accessibilityLabel="Add one minute" />
              <ActionPill label="Done early" onPress={p.onDoneEarly} />
            </>
          )}
        </View>
        {p.deniedLine ? (
          <Body size="secondary" tone="ink3" style={{ marginTop: 20 }}>
            Timers won&apos;t show on the lock screen. Allow notifications in Settings.
          </Body>
        ) : null}
      </ScrollView>
    </View>
  )
}
