// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The Use up row's behaviour: remove a chip with Undo, add by a one-line sheet. */
import { useCallback, useState, type ReactNode } from 'react'
import { TextInput, View } from 'react-native'
import { fontFamily } from '@goose/tokens'
import { Body, Label, Sheet, useTheme } from '@goose/ui-native'
import type { Repos } from '@/data/repo'
import { today } from '@/features/shared/clock'
import { SheetSlab } from '@/features/cook/ui'
import { addUseUp, parseUseUpLine, restoreUseUp, type UseUpChip } from './useUpChips'

export interface UseUp {
  chips: readonly UseUpChip[]
  remove: (chip: UseUpChip) => void
  openAdd: () => void
  /** For the slab's Undo bar; null when nothing was just removed. */
  undo: { label: string; onUndo: () => void; onExpire: () => void; token: string } | null
  /** The add sheet. */
  sheet: ReactNode
}

/** The sheet's content: unmounted with the modal, so each opening starts with an empty field. */
function AddBody({ onAdd }: { onAdd: (line: string) => void }) {
  const { palette } = useTheme()
  const [text, setText] = useState('')
  const parts = parseUseUpLine(text)
  return (
    <>
      <Label>Use up</Label>
      <Body size="title" style={{ marginTop: 8, marginBottom: 12 }}>
        What needs eating soon?
      </Body>
      <View style={{ borderWidth: 1, borderColor: palette.hair, marginBottom: 20 }}>
        <TextInput
          autoFocus
          value={text}
          onChangeText={setText}
          placeholder="chicken, half a cabbage"
          placeholderTextColor={palette.ink3}
          accessibilityLabel="What needs eating soon"
          returnKeyType="done"
          onSubmitEditing={() => onAdd(text)}
          style={{ minHeight: 56, paddingHorizontal: 16, fontSize: 17, fontFamily: fontFamily.wordRegular, color: palette.ink }}
        />
      </View>
      <SheetSlab label="Add" value={parts.length > 1 ? `${parts.length} items` : (parts[0] ?? 'Add')} disabled={parts.length === 0} onPress={() => onAdd(text)} />
    </>
  )
}

export function useUseUp(repos: Repos, chips: readonly UseUpChip[], reload: () => Promise<void>): UseUp {
  const [removed, setRemoved] = useState<UseUpChip | null>(null)
  const [adding, setAdding] = useState(false)

  const remove = useCallback(
    (chip: UseUpChip) => {
      setRemoved(chip)
      void repos.pantry.remove(chip.id).then(reload)
    },
    [repos, reload],
  )

  const undo = removed
    ? {
        label: `${removed.item.name} removed`,
        token: removed.id,
        onUndo: () => {
          const chip = removed
          setRemoved(null)
          void restoreUseUp(repos, chip.item).then(reload)
        },
        onExpire: () => setRemoved((r) => (r?.id === removed.id ? null : r)),
      }
    : null

  const close = () => setAdding(false)
  const add = async (line: string) => {
    if (!parseUseUpLine(line).length) return
    close()
    await addUseUp(repos, line, today())
    await reload()
  }
  const sheet = (
    <Sheet visible={adding} onClose={close} scroll={false}>
      <AddBody onAdd={(line) => void add(line)} />
    </Sheet>
  )

  return { chips, remove, openAdd: () => setAdding(true), undo, sheet }
}
