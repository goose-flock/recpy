// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Cook menu: Ingredients, All steps, Skip this step, Add a timer, Leave
 * cooking, Stop cooking. Ingredients, steps and the timer keypad are pages inside the same sheet.
 */
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { target } from '@goose/tokens'
import { Body, Figure, Label, Sheet, useTheme } from '@goose/ui-native'
import { Hairline, SheetRow, SheetSlab } from './ui'
import type { PrepIngredient } from './useCook'

export interface MenuStep {
  index: number
  text: string
  current: boolean
  done: boolean
}

export interface MenuProps {
  visible: boolean
  ingredients: readonly PrepIngredient[]
  steps: readonly MenuStep[]
  canSkip: boolean
  onClose: () => void
  onGoTo: (index: number) => void
  onSkip: () => void
  onAddTimer: (seconds: number) => void
  onLeave: () => void
  onStop: () => void
}

type Page = 'menu' | 'ingredients' | 'steps' | 'timer'

function Back({ onPress, title }: { onPress: () => void; title: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back to the menu" onPress={onPress} style={{ minHeight: 44, justifyContent: 'center', marginBottom: 8 }}>
      <Label tone="ink">{`‹ ${title}`}</Label>
    </Pressable>
  )
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'] as const

/** Minutes on a keypad: up to three digits, 1 to 999. */
function Keypad({ onStart }: { onStart: (seconds: number) => void }) {
  const { palette } = useTheme()
  const [digits, setDigits] = useState('')
  const minutes = digits ? Number(digits) : 0
  const press = (k: string) => {
    if (k === '⌫') setDigits((d) => d.slice(0, -1))
    else if (k) setDigits((d) => (d + k).replace(/^0+/, '').slice(0, 3))
  }
  return (
    <View>
      <View style={{ alignItems: 'flex-start', marginVertical: 12 }}>
        <Figure value={digits || '0'} unit="min" size="row" color={digits ? palette.ink : palette.ink3} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 20, borderTopWidth: 1, borderLeftWidth: 1, borderColor: palette.hair }}>
        {KEYS.map((k, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={k === '⌫' ? 'Delete' : k || undefined}
            disabled={!k}
            onPress={() => press(k)}
            style={({ pressed }) => ({
              width: '33.333%', height: target.cell, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderBottomWidth: 1, borderColor: palette.hair,
              backgroundColor: pressed ? palette.hair2 : 'transparent',
            })}
          >
            <Body size="title">{k}</Body>
          </Pressable>
        ))}
      </View>
      <SheetSlab label="Start timer" value={minutes > 0 ? `${minutes} min` : 'Minutes'} disabled={minutes <= 0} onPress={() => onStart(minutes * 60)} />
    </View>
  )
}

/** The pages live in the sheet's content, which the modal unmounts when it closes: each opening starts on the menu. */
function MenuPages(p: MenuProps) {
  const [page, setPage] = useState<Page>('menu')
  return (
    <>
      {page === 'menu' ? (
        <View>
          <Label tone="ink" style={{ marginBottom: 8 }}>
            Menu
          </Label>
          <SheetRow label="Ingredients" onPress={() => setPage('ingredients')} />
          <SheetRow label="All steps" onPress={() => setPage('steps')} />
          {p.canSkip ? <SheetRow label="Skip this step" onPress={p.onSkip} /> : null}
          <SheetRow label="Add a timer" onPress={() => setPage('timer')} />
          <SheetRow label="Leave cooking" onPress={p.onLeave} detail={<Body size="secondary" tone="ink3">Timers keep running</Body>} />
          <SheetRow label="Stop cooking" tone="ink2" onPress={p.onStop} detail={<Body size="secondary" tone="ink3">Ends it, stops timers</Body>} />
        </View>
      ) : null}

      {page === 'ingredients' ? (
        <View>
          <Back title="Ingredients" onPress={() => setPage('menu')} />
          {p.ingredients.map((i) => (
            <View key={i.id} style={{ minHeight: 56, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderColor: 'transparent' }}>
              <View style={{ width: 92 }}>{i.amount ? <Figure value={`${i.approx ? '≈' : ''}${i.amount}`} unit={i.unit || undefined} size="list" /> : null}</View>
              <View style={{ flex: 1 }}>
                <Body>{i.name}</Body>
                {i.swappedFrom ? (
                  <Body size="secondary" tone="ink2">
                    {`for ${i.swappedFrom}`}
                  </Body>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {page === 'steps' ? (
        <View>
          <Back title="All steps" onPress={() => setPage('menu')} />
          {p.steps.map((s) => (
            <Pressable
              key={s.index}
              accessibilityRole="button"
              accessibilityLabel={`Step ${s.index + 1}, ${s.text}`}
              onPress={() => p.onGoTo(s.index)}
              style={{ minHeight: 56, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 14 }}
            >
              <Label tone={s.current ? 'ink' : 'ink3'}>{String(s.index + 1).padStart(2, '0')}</Label>
              <Body tone={s.current ? 'ink' : s.done ? 'ink3' : 'ink2'} style={{ flex: 1 }}>
                {s.text}
              </Body>
            </Pressable>
          ))}
          <Hairline />
        </View>
      ) : null}

      {page === 'timer' ? (
        <View>
          <Back title="Add a timer" onPress={() => setPage('menu')} />
          <Keypad onStart={p.onAddTimer} />
        </View>
      ) : null}
    </>
  )
}

export function MenuSheet(p: MenuProps) {
  return (
    <Sheet visible={p.visible} onClose={p.onClose}>
      <MenuPages {...p} />
    </Sheet>
  )
}
