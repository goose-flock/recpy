// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** First run: no recipes. One add slab, no meter, no house cookbook yet. */
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Screen, Slab } from '@goose/ui-native'
import { readClipboardText } from '@/features/shared/clipboard'
import { routes } from '@/features/shared/nav'
import { DishTitle, LinkRow } from '@/features/cook/ui'

export function TonightFirstRun({ header, modals }: { header: ReactNode; modals: ReactNode }) {
  const router = useRouter()
  // the clipboard is read on this tap only, so Android shows no clipboard toast at launch
  const paste = async () => {
    let text = ''
    try {
      text = (await readClipboardText()).trim()
    } catch {
      // nothing to read
    }
    router.push(text ? routes.add({ text }) : routes.add())
  }
  return (
    <Screen footer={<Slab inset={false} label="Add" figure={{ value: 'Paste from clipboard' }} steps={[44, 28]} onPress={() => void paste()} />}>
      {header}
      <View style={{ marginTop: 32 }}>
        <Label>Tonight</Label>
        <DishTitle title="Nothing here yet." style={{ marginTop: 16 }} />
        <Body tone="ink2" style={{ marginTop: 16 }}>
          Save one recipe and Tonight picks it. Share from your browser, or paste a link or the text of one. It stays on this phone.
        </Body>
        <View style={{ marginTop: 24 }}>
          <LinkRow label="Type or paste a recipe" onPress={() => router.push(routes.add())} />
        </View>
      </View>
      {modals}
    </Screen>
  )
}
