// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * A step's text, drawn: words in Archivo Regular, amounts as condensed figures with the unit in caps beside them,
 * timers underlined on Recipe. Wrap it with `stepSegments(...)`.
 */
import { Text, type StyleProp, type TextStyle } from 'react-native'
import { fontFamily, unitSize } from '@goose/tokens'
import { useTone, type Tone } from '@goose/ui-native'
import type { StepSegment } from './stepSegments'

export interface StepTextProps {
  segments: readonly StepSegment[]
  /** The step's font size: 44 or 28 in Cook, 17 on Recipe. */
  size: number
  tone?: Tone
  /** Underline detected timers ("20 min"). Recipe only. */
  underlineTimers?: boolean
  /** Cook caps the system font scale. */
  maxFontSizeMultiplier?: number
  style?: StyleProp<TextStyle>
}

export function StepText({ segments, size, tone = 'ink', underlineTimers = false, maxFontSizeMultiplier, style }: StepTextProps) {
  const color = useTone()(tone)
  const faint = useTone()('ink3')
  const lineHeight = Math.round(size * 1.25)
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[{ fontFamily: fontFamily.wordRegular, fontSize: size, lineHeight, color, includeFontPadding: false }, style]}
    >
      {segments.map((s, i) => {
        if (s.kind === 'text') return s.text
        if (s.kind === 'timer') {
          return underlineTimers ? (
            <Text key={i} style={{ textDecorationLine: 'underline' }}>
              {s.text}
            </Text>
          ) : (
            s.text
          )
        }
        return (
          <Text key={i} style={{ fontFamily: fontFamily.numSemiBold, fontSize: size, color }}>
            {s.approx ? <Text style={{ fontFamily: fontFamily.wordRegular, color: faint }}>≈</Text> : null}
            {s.text}
            {s.unit ? (
              <Text style={{ fontFamily: fontFamily.labelSemiBold, fontSize: unitSize(size), letterSpacing: 0.08 * unitSize(size), textTransform: 'uppercase' }}>{` ${s.unit}`}</Text>
            ) : null}
          </Text>
        )
      })}
    </Text>
  )
}
