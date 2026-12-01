// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Small pieces the recipe screens share: the top bar, quiet links, hairlines and going back. */
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { useRouter, type Href } from 'expo-router'
import { BackIcon, Body, Label, useTheme, type Tone } from '@goose/ui-native'

/** Back one screen, or to `fallback` when this screen was opened straight into (a deep link or a share). */
export function useGoBack(fallback: Href): () => void {
  const router = useRouter()
  return () => (router.canGoBack() ? router.back() : router.replace(fallback))
}

/** `‹ RECIPES` on the left, an optional action on the right (`EDIT`, `TYPE ONE`, `CLOSE`). */
export function TopBar({ back, onBack, action, onAction, actionLabel }: { back?: string; onBack?: () => void; action?: string; onAction?: () => void; actionLabel?: string }) {
  const { palette } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}>
      {back ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${back.toLowerCase()}`} onPress={onBack} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <BackIcon color={palette.ink} />
          <Label tone="ink">{back}</Label>
        </Pressable>
      ) : (
        <View />
      )}
      {action ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel ?? action} onPress={onAction} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Label tone="ink">{action}</Label>
        </Pressable>
      ) : null}
    </View>
  )
}

/** A quiet text link: a label that does something (`CLEAR`, `EDIT FIRST ›`), at least 44 px tall. */
export function QuietLink({ label, onPress, tone = 'ink', align = 'flex-end', accessibilityLabel }: { label: string; onPress?: () => void; tone?: Tone; align?: 'flex-start' | 'flex-end'; accessibilityLabel?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} hitSlop={6} style={{ minHeight: 44, justifyContent: 'center', alignSelf: align }}>
      <Label tone={tone}>{label}</Label>
    </Pressable>
  )
}

export function Hair({ strong = false }: { strong?: boolean }) {
  const { palette } = useTheme()
  return <View style={{ height: 1, backgroundColor: strong ? palette.hair : palette.hair2 }} />
}

/** A tappable row with a hairline above it: 56 px, for sheets and lists. */
export function ListRow({ children, onPress, accessibilityLabel, disabled }: { children: ReactNode; onPress?: () => void; accessibilityLabel?: string; disabled?: boolean }) {
  const { palette } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 56, justifyContent: 'center', borderTopWidth: 1, borderTopColor: palette.hair2 }}
    >
      {children}
    </Pressable>
  )
}

/** A line of text with a state: shows the reading in ink 2. */
export function Note({ children, tone = 'ink2' }: { children: ReactNode; tone?: Tone }) {
  return <Body tone={tone}>{children}</Body>
}
