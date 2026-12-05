// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * One card of the Recipes grid: a square photo, or for a recipe with no photo a type-only cover (its title, set large on a
 * plain ground), then the title and the time with its unit. A favourite wears a small heart.
 */
import { memo } from 'react'
import { Image, Pressable, Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { Body, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import type { RecipeSummary } from '../../data/types'
import { pictureUri } from '../files/images'
import { cardLabel, cardMeta, coverLabel, coverTitleSize } from './cardModel'

const HEART = 'M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.8-8 11-8 11z'

function FavHeart() {
  return (
    <View style={{ position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no">
      <Svg width={13} height={13} viewBox="0 0 24 24">
        <Path d={HEART} fill="#a64dff" />
      </Svg>
    </View>
  )
}

function Cover({ recipe, size }: { recipe: RecipeSummary; size: number }) {
  const { palette } = useTheme()
  const t = coverTitleSize(recipe.title)
  return (
    <View style={{ width: size, height: size, backgroundColor: palette.raise, borderWidth: 1, borderColor: palette.hair2, padding: 12, justifyContent: 'space-between', overflow: 'hidden' }}>
      <Text numberOfLines={1} style={{ fontFamily: fontFamily.labelSemiBold, fontSize: 9, letterSpacing: 0.8, color: palette.ink3, textTransform: 'uppercase' }} maxFontSizeMultiplier={1.2}>
        {coverLabel(recipe)}
      </Text>
      <Text
        numberOfLines={6}
        maxFontSizeMultiplier={1.2}
        style={{ fontFamily: fontFamily.numSemiBold, fontSize: t, lineHeight: Math.round(t * 0.98), letterSpacing: -0.01 * t, color: palette.ink, includeFontPadding: false }}
      >
        {recipe.title}
      </Text>
    </View>
  )
}

function CardImpl({ recipe, size, now, onPress }: { recipe: RecipeSummary; size: number; now: number; onPress(): void }) {
  const { palette } = useTheme()
  const picture = pictureUri(recipe.imageUrl)
  const meta = cardMeta(recipe, now)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={cardLabel(recipe, now)} onPress={onPress} style={{ width: size }}>
      <View style={{ width: size, height: size, backgroundColor: palette.raise }}>
        {picture ? (
          <Image accessibilityIgnoresInvertColors source={{ uri: picture }} resizeMode="cover" resizeMethod="resize" fadeDuration={0} style={{ width: size, height: size }} />
        ) : (
          <Cover recipe={recipe} size={size} />
        )}
        {recipe.favorite ? <FavHeart /> : null}
      </View>
      <Body size="secondary" numberOfLines={2} style={{ marginTop: 8 }}>
        {recipe.title}
      </Body>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 2, flexWrap: 'wrap' }}>
        {meta.minutes ? (
          <>
            <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fontFamily.numMedium, fontSize: 18, color: palette.ink2, fontVariant: ['tabular-nums', 'lining-nums'], includeFontPadding: false }}>
              {meta.minutes}
            </Text>
            <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fontFamily.labelSemiBold, fontSize: 9.5, letterSpacing: 0.8, color: palette.ink3, marginLeft: 3 }}>
              MIN
            </Text>
          </>
        ) : (
          <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fontFamily.wordRegular, fontSize: 13, color: palette.ink3 }}>
            No time set
          </Text>
        )}
        {meta.cooked ? (
          <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fontFamily.wordRegular, fontSize: 13, color: palette.ink3 }}>
            {`  ·  ${meta.cooked}`}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

export const RecipeCard = memo(CardImpl)
