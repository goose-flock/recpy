// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Every recipe is left out by the food settings: say so, point at the settings, no slab. */
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { Label, Pill, Screen } from '@goose/ui-native'
import { routes } from '@/features/shared/nav'
import { DishTitle } from '@/features/cook/ui'

export function TonightAllExcluded({ header, modals }: { header: ReactNode; modals: ReactNode }) {
  const router = useRouter()
  return (
    <Screen>
      {header}
      <View style={{ marginTop: 32 }}>
        <Label>Tonight</Label>
        <DishTitle title="Your food settings leave out every recipe." style={{ marginTop: 16 }} />
        <View style={{ marginTop: 24, flexDirection: 'row' }}>
          <Pill label="Food settings" onPress={() => router.push(routes.you())} />
        </View>
      </View>
      {modals}
    </Screen>
  )
}
