// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The week as seven columns: weekday letter, then the egg (or a dash), then the date. */
import { Text, View } from 'react-native'
import { Egg, useTheme } from '@goose/ui-native'
import { fontFamily, labelStyle } from '@goose/tokens'
import type { StripDay } from './weekModel'

export function DayStrip({ days }: { days: readonly StripDay[] }) {
  const { palette } = useTheme()
  return (
    <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {days.map((d, i) => (
        <View key={`${d.label}${i}`} style={{ flex: 1, alignItems: 'center', gap: 8, minHeight: 44 }}>
          <Text
            style={{
              fontFamily: labelStyle.family,
              fontSize: 11,
              letterSpacing: 0.08 * 11,
              color: d.strong || d.state === 'now' ? palette.ink : palette.ink3,
              includeFontPadding: false,
            }}
          >
            {d.label}
          </Text>
          <View style={{ width: 26, height: 30, alignItems: 'center', justifyContent: 'center' }}>
            {d.state === 'none' ? (
              <View style={{ width: 12, height: 2, backgroundColor: palette.ink3 }} />
            ) : (
              <Egg state={d.state} size={d.state === 'now' ? 28 : 24} label={null} color={d.state === 'now' ? palette.ink : undefined} />
            )}
          </View>
          <Text style={{ fontFamily: fontFamily.wordRegular, fontSize: 12, color: d.strong ? palette.ink : palette.ink3, marginTop: -4, includeFontPadding: false }}>
            {d.sub}
          </Text>
        </View>
      ))}
    </View>
  )
}
