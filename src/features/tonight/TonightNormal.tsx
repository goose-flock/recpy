// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Tonight with a pick: one dish at 44, a reason line made of facts, three
 * cells, up to four alternates, Use up, and a slab that names the first step. Two taps from here to step 1.
 */
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Figure, Label, Pill, Screen, Slab, tick, useTheme } from '@goose/ui-native'
import { routes } from '@/features/shared/nav'
import { StatRow } from '@/features/shared/StatRow'
import { DishTitle, Hairline, LinkRow } from '@/features/cook/ui'
import type { TonightData, TonightDish } from './tonight'
import type { UseUp } from './useUseUp'

type Normal = Extract<TonightData, { state: 'normal' }>

function AlternateRow({ dish, onPress }: { dish: TonightDish; onPress: () => void }) {
  const { palette } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${dish.title}${dish.minutes !== null ? `, ${dish.minutes} minutes` : ''}${dish.altReason ? `, ${dish.altReason}` : ''}`}
      onPress={onPress}
      style={{ minHeight: 64, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderColor: palette.hair }}
    >
      <View style={{ flex: 1 }}>
        <Body>{dish.title}</Body>
        {dish.altReason ? (
          <Body size="secondary" tone="ink2">
            {dish.altReason}
          </Body>
        ) : null}
      </View>
      {dish.minutes !== null ? <Figure value={String(dish.minutes)} unit="min" size="row" /> : null}
    </Pressable>
  )
}

export function TonightNormal({ header, modals, data, useUp, onSelect, onStopStale }: { header: ReactNode; modals: ReactNode; data: Normal; useUp: UseUp; onSelect: (recipeId: string) => void; onStopStale: () => void }) {
  const router = useRouter()
  const { pick } = data
  const planned = pick.entryId !== null
  const cells = [
    { value: pick.minutes !== null ? String(pick.minutes) : '—', label: 'Min' },
    { value: String(pick.steps), label: 'Steps' },
    { value: String(pick.ingredients), label: 'Ingredients' },
  ]
  const label = pick.minutes !== null ? `Cook · ${pick.minutes} min` : 'Cook'
  const open = () => router.push(routes.cook(pick.recipeId, pick.entryId ? { entryId: pick.entryId } : {}))

  return (
    <Screen
      scroll
      footer={<Slab inset={false} label={label} figure={{ value: pick.firstStep }} steps={[44, 28]} onPress={open} undo={useUp.undo ?? undefined} />}
    >
      {header}
      {data.stale ? (
        <Pressable accessibilityRole="button" onPress={onStopStale} style={{ minHeight: 44, justifyContent: 'center', marginTop: 8 }}>
          <Body size="secondary" tone="ink2">
            {`You left ${data.stale.title} unfinished. Stop it?`}
          </Body>
        </Pressable>
      ) : null}

      <View style={{ marginTop: 24 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${planned ? 'Planned for tonight' : 'Tonight'}: ${pick.title}. Open the recipe`} onPress={() => router.push(routes.recipe(pick.recipeId))} hitSlop={8}>
          <Label>{planned ? 'Planned for tonight ›' : 'Tonight ›'}</Label>
        </Pressable>
        <DishTitle title={pick.title} style={{ marginTop: 16 }} />
        {pick.reason ? (
          <Body tone="ink2" style={{ marginTop: 12 }}>
            {pick.reason}
          </Body>
        ) : null}
      </View>

      <View style={{ marginTop: 24 }}>
        <StatRow cells={cells} />
      </View>

      {data.few ? <LinkRow label="Add a new recipe to Recpy" onPress={() => router.push(routes.add())} border={false} /> : null}

      {data.alternates.length > 0 ? (
        <View style={{ marginTop: 32 }}>
          <Label style={{ marginBottom: 12 }}>Or tonight</Label>
          {data.alternates.map((a) => (
            <AlternateRow
              key={a.recipeId}
              dish={a}
              onPress={() => {
                tick()
                onSelect(a.recipeId)
              }}
            />
          ))}
        </View>
      ) : null}

      <View style={{ marginTop: data.alternates.length > 0 ? 32 : 8 }}>
        <Hairline />
        <Label style={{ marginTop: 16, marginBottom: 12 }}>Use up</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {useUp.chips.map((c) => (
            <Pill key={c.id} height={44} label={c.label} accessibilityLabel={`${c.label}. Remove`} onPress={() => useUp.remove(c)} />
          ))}
          <Pill height={44} label="+ Add" accessibilityLabel="Add something to use up" onPress={useUp.openAdd} />
        </View>
      </View>

      {data.excludedCount > 0 ? (
        <View style={{ marginTop: 24 }}>
          <LinkRow
            label={`${data.excludedCount} ${data.excludedCount === 1 ? 'recipe' : 'recipes'} left out by your food settings`}
            onPress={() => router.push(routes.you())}
            tone="ink3"
            border={false}
          />
        </View>
      ) : null}
      {modals}
    </Screen>
  )
}
