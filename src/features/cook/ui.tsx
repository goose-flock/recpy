// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Small drawn parts shared by Tonight, Cook and Finish. Nothing here knows about recipes: titles, hairlines, a row that
 * opens something, the confirm sheet and the slab-styled button inside a sheet.
 */
import type { ReactNode } from 'react'
import { Pressable, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'
import { fontFamily, gutter, slabColors, slabMetrics } from '@goose/tokens'
import { Body, ChevronRight, Figure, Label, Pill, Sheet, useTheme, useTone, type Tone } from '@goose/ui-native'
import { titleSize } from './cookModel'

/** A dish title: condensed bold at 44, falling to 28 when it would not fit two lines. */
/** `narrow`: the title shares its row with a picture, so it falls to 28 sooner. */
export function DishTitle({ title, tone = 'ink', style, narrow = false }: { title: string; tone?: Tone; style?: StyleProp<ViewStyle>; narrow?: boolean }) {
  const color = useTone()(tone)
  const { fontScale } = useWindowDimensions()
  const size = narrow && title.length > 22 ? 28 : titleSize(title, fontScale)
  return (
    <View style={style}>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.3}
        style={{ fontFamily: fontFamily.numSemiBold, fontSize: size, lineHeight: Math.round(size * 1.08), letterSpacing: -0.015 * size, color, includeFontPadding: false }}
      >
        {title}
      </Text>
    </View>
  )
}

export function Hairline({ style }: { style?: StyleProp<ViewStyle> }) {
  const { palette } = useTheme()
  return <View style={[{ height: 1, backgroundColor: palette.hair }, style]} />
}

/** A quiet row that opens something: the label and a chevron, at least 44 high. */
export function LinkRow({ label, onPress, tone = 'ink2', border = true, accessibilityLabel }: { label: string; onPress: () => void; tone?: Tone; border?: boolean; accessibilityLabel?: string }) {
  const { palette } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: border ? 1 : 0, borderBottomWidth: border ? 1 : 0, borderColor: palette.hair }}
    >
      <Body tone={tone}>{label}</Body>
      <ChevronRight size={14} color={palette.ink3} />
    </Pressable>
  )
}

/** Label-sized text that acts like a link: `WEEK ›`, `MENU`, `CLOSE`. At least 44 high. */
export function HeaderAction({ label, onPress, tone = 'ink', accessibilityLabel }: { label: string; onPress: () => void; tone?: Tone; accessibilityLabel?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} hitSlop={8} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
      <Label tone={tone}>{label}</Label>
    </Pressable>
  )
}

/** The inverted-ink block inside a sheet: what the slab is on a screen. */
export function SheetSlab({ label, value, onPress, disabled }: { label: string; value: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme()
  const c = slabColors(theme.slab, theme.palette, theme.app)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={`${label}, ${value}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: c.bg, paddingTop: slabMetrics.top, paddingBottom: 20, paddingHorizontal: gutter, marginHorizontal: -gutter, opacity: disabled ? 0.4 : pressed ? 0.88 : 1 })}
    >
      <Label color={c.fg} style={{ opacity: 0.72 }}>
        {label}
      </Label>
      <Figure value={value} size="row" color={c.fg} weight="semibold" fit steps={[44, 28]} style={{ marginTop: 6, alignSelf: 'stretch' }} />
    </Pressable>
  )
}

/** "Stop cooking X? Its timers stop." with two pills. */
export function ConfirmSheet({
  visible, title, body, confirmLabel, cancelLabel, onConfirm, onCancel,
}: {
  visible: boolean
  title: string
  body?: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Sheet visible={visible} onClose={onCancel} scroll={false}>
      <Body size="title" style={{ marginBottom: body ? 8 : 20 }}>
        {title}
      </Body>
      {body ? (
        <Body tone="ink2" style={{ marginBottom: 20 }}>
          {body}
        </Body>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        <Pill label={cancelLabel} height={56} onPress={onCancel} />
        <Pill label={confirmLabel} height={56} inverted onPress={onConfirm} />
      </View>
    </Sheet>
  )
}

/** A sheet row: the label and a chevron, 56 high, hairline below. */
export function SheetRow({ label, onPress, detail, tone = 'ink' }: { label: string; onPress: () => void; detail?: ReactNode; tone?: Tone }) {
  const { palette } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: palette.hair }}>
      <Body tone={tone}>{label}</Body>
      {detail ?? <ChevronRight size={14} color={palette.ink3} />}
    </Pressable>
  )
}
