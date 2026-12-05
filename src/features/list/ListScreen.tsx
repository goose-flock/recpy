// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The shopping list: merged from the week's dinners, grouped by aisle, tick as you shop, add a line by hand, clear what
 * is ticked. With Pantri installed the one action is "Send to Pantri"; without it a quiet flock-orange line says what
 * Pantri adds. "Share as text" is the secondary way out of the app.
 */
import { useCallback, useState } from 'react'
import { Linking, Pressable, Share, TextInput, View } from 'react-native'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { Body, Egg, Figure, Label, Screen, Slab, useTheme } from '@goose/ui-native'
import { fontFamily, flockApps, flockOrange } from '@goose/tokens'
import { useRepos } from '../../app/_db'
import type { SavedList, SavedListItem } from '../../data/repo/shopping'
import { sendWeekToPantri, type SendResult } from '../../flock/send'
import { pantriLink } from '../../flock/link'
import { SharedText } from '../add/sharedText'
import { now as nowMs, today as todayOf } from '../shared/clock'
import { routes } from '../shared/nav'
import { KeyboardAvoid } from '../recipes/KeyboardAvoid'
import { TopBar, useGoBack } from '../recipes/parts'
import { shareTitle } from '../week/weekModel'
import { addByHand, openList } from './listData'
import { amountParts, forDaysText, subline, handoffChoice, listText, sections, tickedCount, toGet } from './listModel'

const PANTRI_URL = flockApps.find((a) => a.id === 'pantri')?.url ?? 'https://pantri.gooseapps.eu'

export function ListScreen() {
  const repos = useRepos()
  const { palette } = useTheme()
  const close = useGoBack(routes.week())
  const params = useLocalSearchParams<{ weekStart?: string; days?: string }>()
  const weekStart = params.weekStart ?? ''
  const days = (params.days ?? '').split(',').filter(Boolean)
  const today = todayOf()

  const [list, setList] = useState<SavedList | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [pantri, setPantri] = useState(false)
  const [sendState, setSend] = useState<{ key: string; status: 'sending' | SendResult; skipped: number } | null>(null)
  const [text, setText] = useState('')

  const reload = useCallback(async () => {
    if (weekStart) setList(await openList(repos, { weekStart, days, today }))
    setLoaded(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repos, weekStart, params.days, today])

  useFocusEffect(
    useCallback(() => {
      let live = true
      void reload()
      void pantriLink.installed().then((v) => live && setPantri(v))
      return () => {
        live = false
      }
    }, [reload]),
  )
  const items = list?.items ?? []
  // a send belongs to the list it covered: when the lines to buy change (a tick, a clear, a new line), it can be sent again
  const sendKey = items.filter((i) => !i.checked).map((i) => i.id).join(',')
  const send = sendState && sendState.key === sendKey ? sendState : { status: 'idle' as const, skipped: 0 }
  const left = toGet(items)
  const ticked = tickedCount(items)
  const choice = handoffChoice(pantri)

  const tick = async (it: SavedListItem) => {
    if (!list) return
    setList({ ...list, items: list.items.map((x) => (x.id === it.id ? { ...x, checked: !x.checked } : x)) })
    await repos.shopping.setChecked(it.id, !it.checked)
  }
  const clearTicked = async () => {
    if (!list) return
    await repos.shopping.clearChecked(list.id)
    await reload()
  }
  const add = async () => {
    if (!list) return
    const added = await addByHand(repos, list.id, text)
    setText('')
    if (added) await reload()
  }
  const share = async () => {
    const message = listText(items)
    if (!message) return
    if (SharedText.shareWithoutSelf(message, shareTitle(weekStart))) return
    await Share.share({ message, title: shareTitle(weekStart) })
  }
  const sendToPantri = async () => {
    setSend({ key: sendKey, status: 'sending', skipped: 0 })
    try {
      const r = await sendWeekToPantri({ repos, link: pantriLink }, { weekStart, days, today, now: nowMs() })
      if (r.status === 'not_installed') setPantri(false)
      setSend({ key: sendKey, status: r.status, skipped: r.skipped })
    } catch {
      setSend({ key: sendKey, status: 'rejected', skipped: 0 })
    }
  }

  const sent = send.status === 'sent'
  const footer =
    choice.kind === 'send' && items.length > 0 ? (
      <Slab
        variant={sent ? 'ghost' : 'primary'}
        label={choice.label}
        figure={{ value: send.status === 'sending' ? 'Sending…' : sent ? 'Sent' : `${left} ${left === 1 ? 'item' : 'items'}` }}
        steps={[44, 28]}
        onPress={send.status === 'sending' || sent ? undefined : () => void sendToPantri()}
      />
    ) : undefined
  const sendNote =
    send.status === 'rejected'
      ? 'Pantri did not take the list. Open Pantri once, then try again.'
      : send.status === 'too-many'
        ? 'Too many items to send at once (over 200).'
        : send.status === 'empty'
          ? 'Nothing was sent: Pantri could not take any of these lines.'
          : sent && send.skipped > 0
            ? `${send.skipped} ${send.skipped === 1 ? 'line was' : 'lines were'} left out because Pantri could not take ${send.skipped === 1 ? 'it' : 'them'} (no amount or no name).`
            : null

  return (
    <KeyboardAvoid>
      <Screen scroll footer={footer}>
        <TopBar back="Week" onBack={close} action={items.length > 0 ? 'Share as text' : undefined} onAction={() => void share()} />

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 4 }} accessible accessibilityLabel={`${left} to get`}>
          <Figure value={String(left)} unit="to get" size="current" steps={[72]} />
        </View>
        {days.length > 0 ? (
          <Body size="secondary" tone="ink2" style={{ marginTop: 4, marginBottom: 8 }}>
            {forDaysText(days)}
          </Body>
        ) : null}

        {loaded && items.length === 0 ? (
          <Body tone="ink2" style={{ marginTop: 16 }}>Nothing to buy yet. Plan a dinner, or add what you need below.</Body>
        ) : null}

        {sections(items).map((s) => (
          <View key={s.aisle}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, marginTop: 8, borderTopWidth: 1, borderTopColor: palette.hair2 }}>
              <Label tone="ink3">{s.title}</Label>
              <Label tone="ink3">{String(s.items.length)}</Label>
            </View>
            {s.items.map((it) => (
              <Row key={it.id} it={it} onPress={() => void tick(it)} />
            ))}
          </View>
        ))}

        {ticked > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${ticked} ticked`} onPress={() => void clearTicked()} hitSlop={6} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 8 }}>
            <Label tone="ink">{`Clear ticked · ${ticked}`}</Label>
          </Pressable>
        ) : null}

        {list ? (
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void add()}
            returnKeyType="done"
            blurOnSubmit={false}
            placeholder="Add an item"
            placeholderTextColor={palette.ink3}
            accessibilityLabel="Add an item to the list"
            style={{ height: 56, marginTop: 16, borderRadius: 28, borderWidth: 1, borderColor: palette.hair, paddingHorizontal: 24, fontFamily: fontFamily.wordRegular, fontSize: 17, color: palette.ink }}
          />
        ) : null}

        {sendNote ? <Body size="secondary" tone="ink2" style={{ marginTop: 12 }}>{sendNote}</Body> : null}

        {choice.kind === 'about' && items.length > 0 ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="About Pantri, the Flock's shopping list"
            onPress={() => void Linking.openURL(PANTRI_URL).catch(() => {})}
            style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 20, marginTop: 8, borderTopWidth: 1, borderTopColor: palette.hair2 }}
          >
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: flockOrange, marginTop: 8 }} />
            <Body size="secondary" tone="ink2" style={{ flex: 1 }}>
              Pantri can take this list over: your store’s aisle order, what you already have, and sharing with others. <Body size="secondary" tone="flock">About Pantri ›</Body>
            </Body>
          </Pressable>
        ) : null}
      </Screen>
    </KeyboardAvoid>
  )
}

function Row({ it, onPress }: { it: SavedListItem; onPress(): void }) {
  const a = amountParts(it)
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: it.checked }}
      accessibilityLabel={[it.name, a ? `${a.value} ${a.unit}`.trim() : null, it.optional ? 'optional' : null].filter(Boolean).join(', ')}
      onPress={onPress}
      style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14 }}
    >
      <Egg state={it.checked ? 'done' : 'planned'} size={18} label={null} />
      <View style={{ flex: 1 }}>
        <Body tone={it.checked ? 'ink3' : 'ink'} style={it.checked ? { textDecorationLine: 'line-through' } : undefined}>{it.name}</Body>
        {subline(it) ? <Body size="secondary" tone="ink3">{subline(it)}</Body> : null}
      </View>
      {a ? <Figure value={a.value} unit={a.unit || undefined} size="list" color="rgba(128,128,128,0.9)" /> : null}
    </Pressable>
  )
}
