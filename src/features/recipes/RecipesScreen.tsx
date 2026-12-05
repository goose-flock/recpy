// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Recipes: photo cards two to a row (type-only covers for recipes without a photo), search at the thumb, one add slab. A search and the largest text size use rows. */
import { useCallback, useState } from 'react'
import { FlatList, Pressable, TextInput, useWindowDimensions, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { Body, Label, Pill, Screen, Slab, useTheme } from '@goose/ui-native'
import { fontFamily, gutter } from '@goose/tokens'
import { now as nowMs } from '../shared/clock'
import { readClipboardText } from '../shared/clipboard'
import { routes } from '../shared/nav'
import { RecipeRow } from '../shared/RecipeRow'
import { KeyboardAvoid } from './KeyboardAvoid'
import { letterOf, minutesLabel, withLetters } from './recentlyCooked'
import { libraryLayout } from './cardModel'
import { RecipeCard } from './RecipeCard'
import { useRecipesList, type RecipeFilter } from './useRecipesList'
import { DishTitle } from '@/features/cook/ui'

const FILTERS: ReadonlyArray<{ value: RecipeFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'favourites', label: 'Favourites' },
  { value: 'under30', label: 'Under 30' },
]

export const FIRST_RUN_BODY = 'Save one recipe and Tonight picks it. Share from your browser, or paste a link or the text of one. It stays on this phone.'

export function RecipesScreen() {
  const router = useRouter()
  const { palette } = useTheme()
  const list = useRecipesList()
  const [focused, setFocused] = useState(false)
  const searching = list.search.length > 0
  const empty = list.total === 0

  // a search belongs to one visit: leaving the tab clears it, so the lists are back on return
  const { setQuery } = list
  useFocusEffect(useCallback(() => () => setQuery(''), [setQuery]))

  const pasteFromClipboard = async () => {
    let text = ''
    try {
      text = await readClipboardText()
    } catch {
      // no clipboard: open Add empty
    }
    router.push(text.trim() ? routes.add({ text }) : routes.add())
  }

  const { width, fontScale } = useWindowDimensions()
  const layout = libraryLayout({ searching, fontScale })
  const grid = layout === 'grid'
  const indexed = withLetters(list.rows)
  const now = nowMs()
  const gap = 12
  const cardSize = Math.floor((width - 2 * gutter - gap) / 2)

  const header = (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 20, paddingBottom: 8 }}>
        <Label>Recipes</Label>
        {list.total !== null ? <Label tone="ink3">{String(list.total)}</Label> : null}
      </View>
      {empty ? (
        <View style={{ paddingVertical: 16 }}>
          <DishTitle title="Nothing here yet." />
          <Body tone="ink2" style={{ marginTop: 12 }}>
            {FIRST_RUN_BODY}
          </Body>
        </View>
      ) : null}
      {!empty ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Label tone="ink3">{searching ? 'Results' : list.filter === 'all' ? 'A–Z' : (FILTERS.find((f) => f.value === list.filter)?.label ?? '')}</Label>
            {!searching ? <Label tone="ink3">{list.filter === 'all' && list.total !== null ? String(list.total) : `${list.rows.length}${list.hasMore ? '+' : ''}`}</Label> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {FILTERS.map((f) => (
              <Pressable key={f.value} accessibilityRole="button" accessibilityState={{ selected: list.filter === f.value }} onPress={() => list.setFilter(f.value)} hitSlop={4} style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 14 }}>
                <Body size="secondary" strong={list.filter === f.value} tone={list.filter === f.value ? 'ink' : 'ink3'}>
                  {f.label}
                </Body>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  )

  const noMatches = !empty && list.rows.length === 0 && list.total !== null
  const footer = (
    <View>
      {!empty ? (
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, paddingTop: 8 }}>
          <TextInput
            value={list.query}
            onChangeText={list.setQuery}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={list.total === 1 ? 'Search 1 recipe' : `Search ${list.total ?? ''} recipes`.replace('  ', ' ')}
            placeholderTextColor={palette.ink3}
            accessibilityLabel="Search recipes"
            returnKeyType="search"
            autoCorrect={false}
            style={{
              height: 56,
              borderRadius: 28,
              borderWidth: 1,
              borderColor: focused ? palette.ink2 : palette.hair,
              paddingHorizontal: 24,
              fontFamily: fontFamily.wordRegular,
              fontSize: 17,
              color: palette.ink,
            }}
          />
        </View>
      ) : null}
      <Slab inset={false} label="Add" figure={{ value: 'Paste from clipboard' }} steps={[44, 28]} onPress={pasteFromClipboard} />
    </View>
  )

  return (
    <KeyboardAvoid>
      <Screen scroll={false} footer={footer}>
        <FlatList
          key={layout}
          data={indexed}
          numColumns={grid ? 2 : 1}
          columnWrapperStyle={grid ? { gap, marginBottom: 20 } : undefined}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
          keyExtractor={(x) => x.item.id}
          ListHeaderComponent={header}
          ListEmptyComponent={
            noMatches ? (
              <View style={{ paddingTop: 24, gap: 16, alignItems: 'flex-start' }}>
                <Body>{searching ? `Nothing matches “${list.search}”.` : list.filter === 'favourites' ? 'No favourites yet.' : 'No recipes under 30 minutes.'}</Body>
                <Pill label="Clear" onPress={() => (list.setQuery(''), list.setFilter('all'))} />
              </View>
            ) : undefined
          }
          renderItem={({ item: x }) =>
            grid ? (
              <RecipeCard recipe={x.item} size={cardSize} now={now} onPress={() => router.push(routes.recipe(x.item.id))} />
            ) : (
            <RecipeRow recipe={x.item} index={x.index} detail={minutesLabel(x.item) ?? undefined} favorite={x.item.favorite} onPress={() => router.push(routes.recipe(x.item.id))} />
            )
          }
          onEndReached={() => void list.more()}
          onEndReachedThreshold={0.6}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 16 }}
          style={{ flex: 1 }}
        />
      </Screen>
    </KeyboardAvoid>
  )
}

export { letterOf }
