// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The running timers that are not the takeover: two side by side (label over a violet clock at 88,
 * falling to 72), three or more one row each (label and a 44 clock). A tap opens that timer's takeover.
 */
import { Pressable, View, useWindowDimensions } from 'react-native'
import { Figure, Label, useTheme } from '@goose/ui-native'
import { gutter } from '@goose/tokens'
import { formatClock } from '@/cook/timers'
import type { LiveTimer } from './cookModel'

function clockColor(t: LiveTimer, accent: string, ink: string, ink2: string): string {
  return t.status === 'running' ? accent : t.status === 'paused' ? ink2 : ink
}

export function TimerStrip({ timers, onOpen }: { timers: readonly LiveTimer[]; onOpen: (id: string) => void }) {
  const { palette, accentText } = useTheme()
  const { width } = useWindowDimensions()
  if (!timers.length) return null
  const cards = timers.length <= 2
  // two cards share the row inside the gutters
  const cardWidth = (width - gutter * 2 - 12) / 2
  return (
    <View style={{ flexDirection: cards ? 'row' : 'column', gap: cards ? 12 : 0, borderBottomWidth: 1, borderColor: palette.hair, paddingBottom: cards ? 12 : 0 }}>
      {timers.map((t) => (
        <Pressable
          key={t.id}
          accessibilityRole="button"
          accessibilityLabel={`${t.label}, ${t.status === 'done' ? 'done' : formatClock(t.remaining)}. Open the timer`}
          onPress={() => onOpen(t.id)}
          style={
            cards
              ? { width: timers.length === 1 ? undefined : cardWidth, flexGrow: timers.length === 1 ? 1 : 0, minHeight: 56, paddingVertical: 8 }
              : { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderColor: palette.hair }
          }
        >
          <Label tone={t.status === 'done' ? 'ink' : 'ink3'}>{t.status === 'done' ? `${t.label} · done` : t.label}</Label>
          <Figure
            value={formatClock(t.remaining)}
            size={cards ? 'current' : 'row'}
            steps={cards ? [88, 72] : undefined}
            fit={cards}
            weight="light"
            color={clockColor(t, accentText, palette.ink, palette.ink2)}
            style={cards ? { marginTop: 4 } : undefined}
          />
        </Pressable>
      ))}
    </View>
  )
}
