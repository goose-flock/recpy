// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * One step on the screen: the eggs, "Step 4 of 7 · Curry", the step at 44 or 28 with
 * its amounts as figures, what it uses without an amount, and a row for each timer it asks for.
 */
import { useMemo } from 'react'
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native'
import { gutter } from '@goose/tokens'
import { Body, Figure, Label, useTheme } from '@goose/ui-native'
import { formatClock } from '@/cook/timers'
import type { RecipeStep } from '@/data/types'
import type { StepSegment } from '@/features/shared/stepSegments'
import { StepText } from '@/features/shared/StepText'
import { HeaderAction } from './ui'
import { StepEggs } from './StepEggs'
import { TimerStrip } from './TimerStrip'
import { stepLabel, stepTextSize, type EggKind, type LiveTimer, type TimerRow } from './cookModel'

export function plainText(segments: readonly StepSegment[]): string {
  return segments.map((s) => (s.kind === 'amount' ? `${s.text}${s.unit ? ` ${s.unit}` : ''}` : s.text)).join('')
}

export interface StepViewProps {
  step: RecipeStep
  total: number
  eggs: readonly EggKind[] | null
  segments: readonly StepSegment[]
  uses: readonly string[]
  rows: readonly TimerRow[]
  /** "Took 25 min, not 15." for a row, if last time differed. */
  rowNote: (row: TimerRow) => string | null
  strip: readonly LiveTimer[]
  deniedLine: boolean
  onGoTo: (index: number) => void
  onMenu: () => void
  onStartRow: (row: TimerRow) => void
  onOpenTimer: (id: string) => void
}

export function StepView(p: StepViewProps) {
  const { palette } = useTheme()
  const { fontScale } = useWindowDimensions()
  const size = useMemo(() => stepTextSize(plainText(p.segments), fontScale), [p.segments, fontScale])
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingHorizontal: gutter }}>
        <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {p.eggs ? <StepEggs states={p.eggs} onGoTo={p.onGoTo} /> : <View />}
          <HeaderAction label="Menu" tone="ink3" onPress={p.onMenu} />
        </View>
        {p.strip.length ? (
          <View style={{ marginBottom: 8 }}>
            <TimerStrip timers={p.strip} onOpen={p.onOpenTimer} />
          </View>
        ) : null}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
          <Label tone="ink" style={{ marginTop: 12, marginBottom: 12 }}>
            {stepLabel(p.step.position, p.total, p.step.section)}
          </Label>
          <StepText segments={p.segments} size={size} maxFontSizeMultiplier={1.3} />
          {p.uses.length ? (
            <Body tone="ink2" style={{ marginTop: 16 }}>
              {p.uses.join(' · ')}
            </Body>
          ) : null}
          {p.rows.length ? (
            <View style={{ marginTop: 24, borderTopWidth: 1, borderColor: palette.hair }}>
              {p.rows.map((row) => {
                const note = p.rowNote(row)
                return (
                  <Pressable
                    key={row.key}
                    accessibilityRole="button"
                    accessibilityLabel={`Start ${row.label} timer, ${formatClock(row.seconds)}`}
                    onPress={() => p.onStartRow(row)}
                    style={{ minHeight: 64, paddingTop: 12, paddingBottom: 12, borderBottomWidth: p.rows.length > 1 ? 1 : 0, borderColor: palette.hair }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Body>{row.label}</Body>
                      <Figure value={formatClock(row.seconds)} size="row" />
                    </View>
                    {note ? (
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: 4 }}>
                        <Label tone="ink3">Last time</Label>
                        <Body size="secondary" tone="ink2">
                          {note}
                        </Body>
                      </View>
                    ) : null}
                  </Pressable>
                )
              })}
            </View>
          ) : null}
          {p.deniedLine && p.strip.length ? (
            <Body size="secondary" tone="ink3" style={{ marginTop: 16 }}>
              Timers won&apos;t show on the lock screen. Allow notifications in Settings.
            </Body>
          ) : null}
        </ScrollView>
      </View>
    </View>
  )
}
