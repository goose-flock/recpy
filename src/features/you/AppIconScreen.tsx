// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

// /app-icon: the three launcher icon sets, one tap switches (@goose/app-icons).
import { View } from 'react-native'
import { useRouter } from 'expo-router'
import { AppIconPicker, type AppIconSet } from '@goose/app-icons'
import { Body, Label, Pill, Screen } from '@goose/ui-native'
import { ICON_SETS } from './iconSets'

const PREVIEWS = {
  clay: require('../../../assets/icons/clay/preview.png'),
  cutout: require('../../../assets/icons/cutout/preview.png'),
  monogram: require('../../../assets/icons/monogram/preview.png'),
} as const

const SETS: AppIconSet[] = ICON_SETS.map((s) => ({ ...s, preview: PREVIEWS[s.id] }))

export default function AppIconScreen() {
  const router = useRouter()
  return (
    <Screen mode="theme" app="recpy" scroll>
      <View style={{ paddingTop: 20, gap: 8 }}>
        <Label>You</Label>
        <Body size="title" accessibilityRole="header">App icon</Body>
      </View>
      <AppIconPicker sets={SETS} note="Recpy closes once while the icon switches." style={{ marginTop: 24 }} />
      <Pill label="Done" height={44} inverted onPress={() => router.back()} style={{ marginTop: 32, alignSelf: 'flex-start' }} />
    </Screen>
  )
}
