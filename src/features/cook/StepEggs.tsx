// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** One egg per step: done filled, current ringed, skipped dashed, the rest hollow. A done egg takes you back to that step. */
import { Pressable, View } from 'react-native'
import { Egg, useTheme } from '@goose/ui-native'
import type { EggKind } from './cookModel'

export function StepEggs({ states, size = 22, onGoTo }: { states: readonly EggKind[]; size?: number; onGoTo?: (index: number) => void }) {
  const { palette } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }} accessibilityRole="list">
      {states.map((state, i) => (
        <Pressable
          key={i}
          accessibilityRole="button"
          accessibilityLabel={`Step ${i + 1}, ${state === 'done' ? 'done' : state === 'now' ? 'current' : state === 'missing' ? 'skipped' : 'to do'}`}
          disabled={!onGoTo || state === 'planned'}
          onPress={() => onGoTo?.(i)}
          hitSlop={{ top: 11, bottom: 11, left: 2, right: 2 }}
          style={{ paddingHorizontal: 3 }}
        >
          {/* ringed = now, in ink; accent = done (the design system) */}
          <Egg state={state} size={size} label={null} color={state === 'now' ? palette.ink : undefined} />
        </Pressable>
      ))}
    </View>
  )
}
