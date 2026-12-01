// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Long-press an ingredient on Prep: "Swap lime for…" with one field and a slab that says the swap. */
import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { fontFamily } from '@goose/tokens'
import { Body, Label, Sheet, useTheme } from '@goose/ui-native'
import { SheetSlab } from './ui'

function SwapBody({ ingredient, onSwap }: { ingredient: string; onSwap: (original: string, replacement: string) => void }) {
  const { palette } = useTheme()
  const [text, setText] = useState('')
  const replacement = text.trim()
  const go = () => {
    if (replacement) onSwap(ingredient, replacement)
  }
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
  return (
    <>
      <Label>Swap</Label>
      <Body size="title" style={{ marginTop: 8, marginBottom: 12 }}>{`Swap ${ingredient} for…`}</Body>
      <View style={{ borderWidth: 1, borderColor: palette.hair, marginBottom: 20 }}>
        <TextInput
          autoFocus
          value={text}
          onChangeText={setText}
          placeholder="lemon"
          placeholderTextColor={palette.ink3}
          accessibilityLabel="Swap for"
          returnKeyType="done"
          onSubmitEditing={go}
          style={{ minHeight: 56, paddingHorizontal: 16, fontSize: 17, fontFamily: fontFamily.wordRegular, color: palette.ink }}
        />
      </View>
      <SheetSlab label="Swap" value={replacement ? `${cap(ingredient)} → ${replacement}` : 'Swap'} disabled={!replacement} onPress={go} />
    </>
  )
}

export function SwapSheet({ ingredient, onClose, onSwap }: { ingredient: string | null; onClose: () => void; onSwap: (original: string, replacement: string) => void }) {
  return (
    <Sheet visible={!!ingredient} onClose={onClose} scroll={false}>
      {ingredient ? <SwapBody ingredient={ingredient} onSwap={onSwap} /> : null}
    </Sheet>
  )
}
