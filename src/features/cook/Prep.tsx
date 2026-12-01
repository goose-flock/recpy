// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Prep, before the first step: servings and units, what last time taught,
 * and what is on the counter. The slab starts step 1 and names it.
 */
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { gutter } from '@goose/tokens'
import { Body, Egg, Figure, Label, Segmented, Stepper, useTheme } from '@goose/ui-native'
import type { Recipe } from '@/data/types'
import { UNITS_OPTIONS, type UnitsMode } from '@/features/shared/units'
import { DishTitle, Hairline, HeaderAction } from './ui'
import type { LastTime } from './lastTime'
import { netSubstitutions } from './cookModel'
import type { PrepIngredient } from './useCook'

export interface PrepProps {
  recipe: Recipe
  servings: number
  mode: UnitsMode
  last: LastTime | null
  ingredients: readonly PrepIngredient[]
  substitutions: ReadonlyArray<{ original: string; replacement: string }>
  onBack: () => void
  onServings: (n: number) => void
  onMode: (m: UnitsMode) => void
  onApplySubstitution: (original: string, replacement: string) => void
  onSwap: (ing: PrepIngredient) => void
}

function ApplyRow({ text, applied, onPress }: { text: string; applied: boolean; onPress: () => void }) {
  const { palette } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={applied ? `${text}. Applied` : `${text}. Apply`}
      disabled={applied}
      onPress={onPress}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderColor: palette.hair }}
    >
      <Body tone={applied ? 'ink3' : 'ink'}>{text}</Body>
      <Label tone={applied ? 'ink3' : 'ink'}>{applied ? 'Applied' : 'Apply'}</Label>
    </Pressable>
  )
}

export function Prep(p: PrepProps) {
  const { palette } = useTheme()
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [servingsApplied, setServingsApplied] = useState(false)
  const initialServings = useMemo(() => p.servings, []) // eslint-disable-line react-hooks/exhaustive-deps
  const net = netSubstitutions(p.substitutions)
  const toggle = (id: string) =>
    setTicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const showServingsRow = !!p.last && (p.last.servings !== initialServings || servingsApplied)

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: gutter }}>
        <View style={{ minHeight: 56, justifyContent: 'center', alignItems: 'flex-start' }}>
          <HeaderAction label="‹ Recipe" accessibilityLabel="Back to the recipe" onPress={p.onBack} />
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 32 }}>
        <Label>Before you cook</Label>
        <DishTitle title={p.recipe.title} style={{ marginTop: 12 }} />

        <View style={{ marginTop: 20, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <Figure value={String(p.servings)} size="row" />
            <Label>Serves</Label>
          </View>
          <Stepper
            value={p.servings}
            min={1}
            max={99}
            size={56}
            decrementLabel="Fewer servings"
            incrementLabel="More servings"
            onChange={(n) => {
              if (n !== p.servings) p.onServings(n)
            }}
          />
          <Segmented options={UNITS_OPTIONS} value={p.mode} onChange={p.onMode} height={56} accessibilityLabel="Units" />
        </View>

        {p.last && (p.last.body || showServingsRow || p.last.substitutions.length > 0) ? (
          <View style={{ marginTop: 20, borderTopWidth: 1, borderColor: palette.hair, paddingTop: 16 }}>
            <Label>{`Last time · ${p.last.dateLabel}`}</Label>
            {p.last.body ? <Body style={{ marginTop: 8, marginBottom: 12 }}>{p.last.body}</Body> : <View style={{ height: 12 }} />}
            {showServingsRow ? (
              <ApplyRow
                text={`Use ${p.last.servings} ${p.last.servings === 1 ? 'serving' : 'servings'} again`}
                applied={p.servings === p.last.servings && servingsApplied}
                onPress={() => {
                  setServingsApplied(true)
                  p.onServings(p.last!.servings)
                }}
              />
            ) : null}
            {p.last.substitutions.map((s) => (
              <ApplyRow
                key={`${s.original}>${s.replacement}`}
                text={`Swap ${s.original} for ${s.replacement} again`}
                applied={net.some((n) => n.original.toLowerCase() === s.original.toLowerCase() && n.replacement.toLowerCase() === s.replacement.toLowerCase())}
                onPress={() => p.onApplySubstitution(s.original, s.replacement)}
              />
            ))}
            <Hairline />
          </View>
        ) : null}

        <Label style={{ marginTop: 28, marginBottom: 12 }}>{`On the counter · ${ticked.size} of ${p.ingredients.length}`}</Label>
        {p.ingredients.map((i) => {
          const on = ticked.has(i.id)
          const dim = on ? 'ink3' : 'ink'
          const second = [i.swappedFrom ? `for ${i.swappedFrom}` : null, i.from, i.optional ? 'optional' : null].filter(Boolean).join(' · ')
          return (
            <Pressable
              key={i.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${i.amount} ${i.unit} ${i.name}`.replace(/\s+/g, ' ').trim()}
              accessibilityHint="Long press to swap"
              onPress={() => toggle(i.id)}
              onLongPress={() => p.onSwap(i)}
              style={{ minHeight: 56, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderColor: palette.hair }}
            >
              <Egg state={on ? 'done' : 'planned'} size={22} label={null} />
              <View style={{ width: 92 }}>
                {i.amount ? <Figure value={`${i.approx ? '≈' : ''}${i.amount}`} unit={i.unit || undefined} size="list" color={on ? palette.ink3 : palette.ink} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Body tone={dim}>{i.name ? i.name[0].toUpperCase() + i.name.slice(1) : i.name}</Body>
                {second ? (
                  <Body size="secondary" tone="ink2">
                    {second}
                  </Body>
                ) : null}
                {i.lastNote ? (
                  <Body size="secondary" tone="ink2">
                    {`Last time: ${i.lastNote}`}
                  </Body>
                ) : null}
              </View>
            </Pressable>
          )
        })}
        {p.recipe.equipment.length ? (
          <Body size="secondary" tone="ink2" style={{ marginTop: 20 }}>
            {`You will need: ${p.recipe.equipment.join(', ')}`}
          </Body>
        ) : null}
      </ScrollView>
    </View>
  )
}
