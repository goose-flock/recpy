// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * One row of the Recipes list. The A–Z list passes `index` (the letter column, '' when the letter
 * already showed) and `detail` as the minutes, drawn as a 28 condensed figure in ink 2. RECENTLY COOKED passes neither
 * `index` nor a figure: its `detail` is a day ("Tue") in ink 2. A favourite gets a small filled violet egg after its title.
 */
import { Pressable, View } from 'react-native'
import { Body, Egg, Figure, Label, useTheme } from '@goose/ui-native'
import type { RecipeSummary } from '../../data/types'

export interface RecipeRowProps {
  recipe: RecipeSummary
  /** The letter column: shown on the first title of each letter. Pass '' on the others; leave undefined for no column. */
  index?: string
  /** What sits at the right in ink 2 (minutes, or "Tue"). */
  detail?: string
  favorite?: boolean
  onPress(): void
}

export function RecipeRow({ recipe, index, detail, favorite, onPress }: RecipeRowProps) {
  const { palette } = useTheme()
  const az = index !== undefined
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[recipe.title, favorite ? 'favourite' : null, az ? (detail ? `${detail} minutes` : 'no time set') : detail || null].filter(Boolean).join(', ')}
      onPress={onPress}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: palette.hair2, paddingVertical: 6 }}
    >
      {az ? (
        <View style={{ width: 40 }}>{index ? <Label tone="ink">{index}</Label> : null}</View>
      ) : null}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12 }}>
        <Body numberOfLines={1} style={{ flexShrink: 1 }}>
          {recipe.title}
        </Body>
        {favorite ? <Egg state="done" size={12} label={null} /> : null}
      </View>
      {az ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Figure size="list" value={detail || '—'} color={palette.ink2} />
          {detail ? <Label tone="ink3">Min</Label> : null}
        </View>
      ) : detail ? <Body tone="ink2">{detail}</Body> : null}
    </Pressable>
  )
}
