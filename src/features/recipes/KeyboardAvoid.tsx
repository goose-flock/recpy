// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Keeps its children above the soft keyboard, on the screen's own ground colour (edge-to-edge Android does not resize the window). */
import type { ReactNode } from 'react'
import { KeyboardAvoidingView, useColorScheme } from 'react-native'
import { palettes } from '@goose/tokens'

export function KeyboardAvoid({ children, mode = 'theme' }: { children: ReactNode; mode?: 'theme' | 'black' }) {
  const scheme = useColorScheme()
  const ground = mode === 'black' ? '#000' : palettes[scheme === 'light' ? 'light' : 'dark'].ground
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: ground }}>
      {children}
    </KeyboardAvoidingView>
  )
}

/** Pads a sheet's content by the keyboard height (a sheet's window is not resized on edge-to-edge Android). */
export function SheetAvoid({ children }: { children: ReactNode }) {
  return <KeyboardAvoidingView behavior="padding">{children}</KeyboardAvoidingView>
}
