// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Week sheet: dinner only, a strip, a row per day, hand-placed dinners locked, and one slab to the shopping list. */
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, Share, TextInput, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { Body, Egg, Label, Pill, Sheet, Slab, UndoBar, useTheme } from '@goose/ui-native'
import { fontFamily, gutter } from '@goose/tokens'
import { useRepos } from '../../app/_db'
import type { MealPlan, PlanEntry } from '../../data/types'
import { weekStartOf } from '../../plan/dates'
import { generateWeek } from '../../plan/service'
import { sendWeekToPantri, type SendResult } from '../../flock/send'
import { pantriLink } from '../../flock/link'
import { SharedText } from '../add/sharedText'
import { now as nowMs, today as todayOf } from '../shared/clock'
import { routes } from '../shared/nav'
import { useSettings } from '../shared/useSettings'
import { KeyboardAvoid, SheetAvoid } from '../recipes/KeyboardAvoid'
import { ListRow, QuietLink, useGoBack } from '../recipes/parts'
import { DayStrip } from './DayStrip'
import { listToText, lineCount } from './shareText'
import { cookedMinutesFor, shoppingForDays, suggestionsFor, type Suggestion } from './weekData'
import { daysBefore, nextWeek, noRecipesView, shareTitle, shopSlabText, weekModel, weekdayName, type WeekRow } from './weekModel'

type Pick = { recipeId: string; title: string; reason?: string | null }
type SheetState = { kind: 'add'; day: string } | { kind: 'entry'; row: WeekRow } | { kind: 'swap'; row: WeekRow } | { kind: 'move'; row: WeekRow } | null
type PantriSend = { key: string; status: 'sending' | SendResult; skipped?: number }
type Undo = { token: number; label: string; run(): Promise<void> }

/** Whether Pantri is on this phone. Asked again on every focus: it can be installed or removed while the sheet is closed. */
function usePantriInstalled(): [boolean, (v: boolean) => void] {
  const [installed, setInstalled] = useState(false)
  useFocusEffect(
    useCallback(() => {
      let live = true
      void pantriLink.installed().then((v) => live && setInstalled(v))
      return () => {
        live = false
      }
    }, []),
  )
  return [installed, setInstalled]
}

export function WeekScreen() {
  const router = useRouter()
  const repos = useRepos()
  const { settings } = useSettings()
  const { palette } = useTheme()
  const close = useGoBack(routes.tonight())

  const today = todayOf()
  const thisWeek = weekStartOf(today, settings.weekStartsOn)
  const [weekStart, setWeekStart] = useState(thisWeek)
  const [plan, setPlan] = useState<MealPlan | null>(null)
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [minutes, setMinutes] = useState<Record<string, number>>({})
  const [recipeCount, setRecipeCount] = useState<number | null>(null)
  const [shopCount, setShopCount] = useState<{ key: string; n: number } | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [sheet, setSheet] = useState<SheetState>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const [pantriInstalled, setPantriInstalled] = usePantriInstalled()
  const [pantriSend, setPantriSend] = useState<PantriSend | null>(null)

  const model = weekModel({ weekStart, today, plan, titles, cookedMinutes: minutes })
  const view = noRecipesView(recipeCount, model.rows)

  const load = useCallback(async () => {
    const p = await repos.plans.getWeek(weekStart)
    setPlan(p)
    const t: Record<string, string> = {}
    for (const e of p?.entries ?? []) {
      if (!e.recipeId || t[e.recipeId]) continue
      const r = await repos.recipes.get(e.recipeId)
      if (r) t[e.recipeId] = r.title
    }
    setTitles(t)
    setMinutes(await cookedMinutesFor(repos, p))
    setRecipeCount(await repos.recipes.count())
  }, [repos, weekStart])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  // the slab says how many lines the share will carry
  const shopKey = `${weekStart}|${model.shopDays.join(',')}`
  useEffect(() => {
    if (model.shopDays.length === 0) return
    let live = true
    void shoppingForDays(repos, weekStart, model.shopDays, today).then((proj) => live && setShopCount({ key: shopKey, n: lineCount(proj) }))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repos, weekStart, shopKey, plan, today])
  const shopLines = shopCount && shopCount.key === shopKey ? shopCount.n : 0

  // what a Pantri send covers: the slab's days and the plan's dinners; a change in either makes it sendable again
  const sendKey = `${shopKey}|${(plan?.entries ?? []).map((e) => `${e.id}:${e.recipeId}:${e.servings}:${e.status}`).join(',')}`
  const sendNow = pantriSend && pantriSend.key === sendKey ? pantriSend.status : null
  const sendSkipped = pantriSend && pantriSend.key === sendKey ? pantriSend.skipped ?? 0 : 0
  const skippedText = sendSkipped > 0 ? `${sendSkipped} ${sendSkipped === 1 ? 'line was' : 'lines were'} skipped because Pantri could not take ${sendSkipped === 1 ? 'it' : 'them'} (no amount or no name).` : ''

  const sendToPantri = async () => {
    const key = sendKey
    setPantriSend({ key, status: 'sending' })
    let status: PantriSend['status']
    let skipped = 0
    try {
      const r = await sendWeekToPantri({ repos, link: pantriLink }, { weekStart, days: model.shopDays, today, now: nowMs() })
      if (r.status === 'not_installed') setPantriInstalled(false)
      status = r.status
      skipped = r.skipped
    } catch {
      status = 'rejected'
    }
    setPantriSend({ key, status, skipped })
  }

  const newUndo = (label: string, run: () => Promise<void>) => setUndo({ token: Date.now(), label, run })

  const place = async (day: string, pick: Pick) => {
    const p = await repos.plans.ensureWeek(weekStart, settings.defaultServings)
    await repos.plans.setEntry(p.id, { day, recipeId: pick.recipeId, servings: settings.defaultServings, locked: true })
    setSheet(null)
    await load()
  }

  const eatingOut = async (row: WeekRow) => {
    const p = await repos.plans.ensureWeek(weekStart, settings.defaultServings)
    await repos.plans.setEntry(p.id, { day: row.day, recipeId: null, title: 'Out', servings: settings.defaultServings, locked: true })
    setSheet(null)
    await load()
  }

  const clearEntry = async (row: WeekRow) => {
    const e = plan?.entries.find((x) => x.id === row.entryId)
    if (!plan || !e) return
    await repos.plans.clearEntry(plan.id, e.day, e.slot)
    setSheet(null)
    await load()
    newUndo(`${row.title} cleared`, async () => {
      await repos.plans.setEntry(plan.id, { day: e.day, slot: e.slot, recipeId: e.recipeId, title: e.title, servings: e.servings, locked: e.locked, reasons: e.reasons })
      await load()
    })
  }

  const moveTo = async (row: WeekRow, day: string) => {
    if (row.entryId) await repos.plans.move(row.entryId, day)
    setSheet(null)
    await load()
  }

  const fill = async () => {
    const before: PlanEntry[] = (plan?.entries ?? []).filter((e) => !e.locked && e.status === 'planned')
    const res = await generateWeek(repos, { day: weekStart, today, now: nowMs(), slots: ['dinner'], skipDays: daysBefore(weekStart, today) })
    setWarnings(res.result.warnings)
    await load()
    newUndo('Empty days filled', async () => {
      const p = await repos.plans.getWeek(weekStart)
      if (p) await repos.plans.replaceUnlocked(p.id, before.map((e) => ({ day: e.day, slot: e.slot, recipeId: e.recipeId, title: e.title, servings: e.servings, reasons: e.reasons })))
      setWarnings([])
      await load()
    })
  }

  const shareList = async () => {
    const proj = await shoppingForDays(repos, weekStart, model.shopDays, today)
    const message = listToText(proj)
    if (!message) return
    // Android: the chooser without Recpy in it (its own share filter would list it); elsewhere the stock sheet
    if (SharedText.shareWithoutSelf(message, shareTitle(weekStart))) return
    await Share.share({ message, title: shareTitle(weekStart) })
  }

  const slab =
    model.shopDays.length > 0 ? (
      <Slab label="To your shopping list" figure={{ value: shopSlabText(model.shopDays, shopLines) }} steps={[44, 28]} onPress={shareList} />
    ) : undefined
  const footer = undo ? (
    <View>
      <UndoBar
        label={undo.label}
        token={undo.token}
        onUndo={() => {
          const u = undo
          setUndo(null)
          void u.run()
        }}
        onExpire={() => setUndo(null)}
      />
      {slab}
    </View>
  ) : (
    slab
  )

  return (
    <KeyboardAvoid>
      {/* not a <Screen>: that paints the page ground, and the week is a raised sheet (palette.sheet from the route) */}
      <View style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 32 }}>
        <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 4 }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: palette.hair }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 56 }}>
          <Label tone="ink">{model.header}</Label>
          <QuietLink label="Close" onPress={close} />
        </View>

        <DayStrip days={model.strip} />

        <View style={{ marginTop: 16 }}>
          {view.hint ? (
            <Body tone="ink2" style={{ marginTop: 16, marginBottom: view.rows ? 8 : 0 }}>Add a few recipes first; the week is planned from your own recipes.</Body>
          ) : null}
          {view.rows ? model.rows.map((row) => <Row key={row.key} row={row} onPress={() => setSheet(row.kind === 'empty' ? { kind: 'add', day: row.day } : { kind: 'entry', row })} />) : null}
        </View>

        {warnings.map((w) => (
          <Body key={w} size="secondary" tone="ink2" style={{ marginTop: 8 }}>{w}</Body>
        ))}

        {model.emptyDays.length > 0 && (recipeCount ?? 0) >= 3 ? (
          <View style={{ marginTop: 20, alignItems: 'flex-start' }}>
            <Pill label="Fill the empty days" onPress={() => void fill()} />
          </View>
        ) : null}

        {pantriInstalled && model.shopDays.length > 0 && shopLines > 0 ? (
          <View style={{ marginTop: 20, alignItems: 'flex-start' }}>
            <Pill
              label={sendNow === 'sending' ? 'Sending…' : sendNow === 'sent' ? (sendSkipped > 0 ? `Sent to Pantri, ${sendSkipped} skipped` : 'Sent to Pantri') : 'Send to Pantri'}
              onPress={sendNow === 'sending' || sendNow === 'sent' ? undefined : () => void sendToPantri()}
            />
            {sendNow === 'sent' && sendSkipped > 0 ? (
              <Body size="secondary" tone="ink2" style={{ marginTop: 8 }}>{skippedText}</Body>
            ) : null}
            {sendNow === 'empty' && sendSkipped > 0 ? (
              <Body size="secondary" tone="ink2" style={{ marginTop: 8 }}>Nothing was sent: {skippedText}</Body>
            ) : null}
            {sendNow === 'rejected' ? (
              <Body size="secondary" tone="ink2" style={{ marginTop: 8 }}>Pantri did not take the list. Open Pantri once, then try again.</Body>
            ) : null}
            {sendNow === 'too-many' ? (
              <Body size="secondary" tone="ink2" style={{ marginTop: 8 }}>Too many items to send at once (over 200).</Body>
            ) : null}
          </View>
        ) : null}

        <View style={{ marginTop: 12 }}>
          {weekStart === thisWeek ? (
            <QuietLink label="Next week ›" onPress={() => setWeekStart(nextWeek(weekStart))} tone="ink2" align="flex-start" />
          ) : (
            <QuietLink label="‹ This week" onPress={() => setWeekStart(thisWeek)} tone="ink2" align="flex-start" />
          )}
        </View>
        </ScrollView>
        {footer}
      </View>

      <DayPicker
        sheet={sheet}
        repos={repos}
        weekStart={weekStart}
        today={today}
        onClose={() => setSheet(null)}
        onPlace={place}
        onOpen={(row) => router.push(routes.recipe(row.recipeId as string))}
        onCook={(row) => router.push(routes.cook(row.recipeId as string, { entryId: row.entryId ?? undefined }))}
        onSwapMode={(row) => setSheet({ kind: 'swap', row })}
        onMoveMode={(row) => setSheet({ kind: 'move', row })}
        onOut={eatingOut}
        onClear={clearEntry}
        onMove={moveTo}
        titles={titles}
        weekDaysList={model.strip.map((d) => d.day)}
        entries={plan?.entries ?? []}
      />
    </KeyboardAvoid>
  )
}

function Row({ row, onPress }: { row: WeekRow; onPress(): void }) {
  const { palette } = useTheme()
  const tone = row.past ? 'ink3' : 'ink'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={row.kind === 'empty' ? `Add a dinner on ${weekdayName(row.day)}` : `${row.title}, ${row.right}${row.servingsLine ? `, ${row.servingsLine}` : ''}`}
      onPress={onPress}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: palette.hair2 }}
    >
      <View style={{ width: 52 }}>
        <Label tone={row.past ? 'ink3' : 'ink2'}>{row.weekday}</Label>
      </View>
      <View style={{ width: 40, alignItems: 'flex-start' }}>
        {row.egg === 'none' ? <View style={{ width: 16, height: 2, backgroundColor: palette.ink3 }} /> : <Egg state={row.egg} size={row.egg === 'now' ? 26 : 22} label={null} color={row.egg === 'now' ? palette.ink : undefined} />}
      </View>
      <View style={{ flex: 1, paddingVertical: 8 }}>
        <Body tone={row.kind === 'empty' ? 'ink2' : tone} numberOfLines={1}>
          {row.title}
        </Body>
        {row.servingsLine ? (
          <Body size="secondary" tone="ink3" numberOfLines={1}>
            {row.servingsLine}
          </Body>
        ) : null}
      </View>
      {row.kind === 'empty' ? (
        <Body size="title" style={{ lineHeight: 30 }}>+</Body>
      ) : (
        <Body tone={row.past ? 'ink3' : 'ink2'} style={{ marginLeft: 12 }}>
          {row.right}
        </Body>
      )}
    </Pressable>
  )
}

type Handlers = {
  weekStart: string
  today: string
  onClose(): void
  onPlace(day: string, pick: Pick): Promise<void>
}

/** The week's sheets: Dinner for <day>, the entry menu, Swap and Move to. */
function DayPicker({ sheet, ...p }: {
  sheet: SheetState
  repos: ReturnType<typeof useRepos>
  weekStart: string
  today: string
  titles: Record<string, string>
  weekDaysList: string[]
  entries: PlanEntry[]
  onClose(): void
  onPlace(day: string, pick: Pick): Promise<void>
  onOpen(row: WeekRow): void
  onCook(row: WeekRow): void
  onSwapMode(row: WeekRow): void
  onMoveMode(row: WeekRow): void
  onOut(row: WeekRow): Promise<void>
  onClear(row: WeekRow): Promise<void>
  onMove(row: WeekRow, day: string): Promise<void>
}) {
  if (!sheet) return null

  if (sheet.kind === 'add') return <AddSheet key={sheet.day} day={sheet.day} {...p} />
  if (sheet.kind === 'swap') return <SwapSheet key={sheet.row.day} row={sheet.row} {...p} />

  if (sheet.kind === 'move') {
    const targets = p.weekDaysList.filter((d) => d >= p.today && d !== sheet.row.day)
    return (
      <Sheet visible onClose={p.onClose}>
        <Label tone="ink3" style={{ marginBottom: 8 }}>{`Move ${sheet.row.title} to`}</Label>
        {targets.map((d) => {
          const taken = p.entries.find((e) => e.day === d && e.slot === 'dinner' && e.status !== 'skipped')
          return (
            <ListRow key={d} onPress={() => void p.onMove(sheet.row, d)}>
              <Body>{weekdayName(d)}</Body>
              {taken ? <Body size="secondary" tone="ink2">{`Swaps with ${taken.recipeId ? (p.titles[taken.recipeId] ?? 'a dinner') : (taken.title ?? 'a dinner')}`}</Body> : null}
            </ListRow>
          )
        })}
      </Sheet>
    )
  }

  const row = sheet.row
  const cooked = row.egg === 'done'
  return (
    <Sheet visible onClose={p.onClose}>
      <Label tone="ink3" style={{ marginBottom: 8 }}>{row.title}</Label>
      {row.recipeId ? (
        <ListRow onPress={() => (p.onClose(), p.onOpen(row))}>
          <Body>Open recipe</Body>
        </ListRow>
      ) : null}
      {row.recipeId && !cooked ? (
        <ListRow onPress={() => (p.onClose(), p.onCook(row))}>
          <Body>Cook</Body>
        </ListRow>
      ) : null}
      {!cooked ? (
        <>
          <ListRow onPress={() => p.onSwapMode(row)}>
            <Body>Swap</Body>
          </ListRow>
          <ListRow onPress={() => p.onMoveMode(row)}>
            <Body>Move to…</Body>
          </ListRow>
          {!row.out ? (
            <ListRow onPress={() => void p.onOut(row)}>
              <Body>Eating out</Body>
            </ListRow>
          ) : null}
        </>
      ) : null}
      <ListRow onPress={() => void p.onClear(row)}>
        <Body>Clear</Body>
      </ListRow>
    </Sheet>
  )
}

/** "Dinner for Sunday": a search over your recipes and the top three for that day. One tap places it, locked. */
function AddSheet({ day, repos, ...p }: { day: string; repos: ReturnType<typeof useRepos> } & Handlers) {
  const { palette } = useTheme()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Pick[]>([])
  const [top, setTop] = useState<Suggestion[]>([])

  useEffect(() => {
    let live = true
    void suggestionsFor(repos, { weekStart: p.weekStart, day, today: p.today, now: Date.now(), limit: 3 }).then((s) => live && setTop(s))
    return () => {
      live = false
    }
  }, [repos, day, p.weekStart, p.today])

  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      void repos.recipes.list({ search: query.trim() || undefined, order: 'title', limit: 20 }).then((r) => live && setFound(r.map((x) => ({ recipeId: x.id, title: x.title }))))
    }, 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [repos, query])

  // The top picks are not listed again under "Your recipes"; a search lists everything that matches.
  const picked = new Set(query.trim() === '' ? top.map((s) => s.recipeId) : [])
  const rest = found.filter((r) => !picked.has(r.recipeId))

  return (
    <Sheet visible onClose={p.onClose}>
      <SheetAvoid>
        <Label tone="ink3">{`Dinner for ${weekdayName(day)}`}</Label>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search your recipes"
          placeholderTextColor={palette.ink3}
          accessibilityLabel="Search your recipes"
          style={{ height: 56, marginTop: 12, marginBottom: 8, borderWidth: 1, borderColor: palette.hair, borderRadius: 28, paddingHorizontal: 24, fontFamily: fontFamily.wordRegular, fontSize: 17, color: palette.ink }}
        />
        {query.trim() === '' && top.length > 0 ? (
          <View>
            <Label tone="ink3" style={{ marginTop: 8, marginBottom: 4 }}>{`For ${weekdayName(day)}`}</Label>
            {top.map((s) => (
              <ListRow key={`top-${s.recipeId}`} onPress={() => void p.onPlace(day, s)}>
                <Body>{s.title}</Body>
                {s.reason ? <Body size="secondary" tone="ink2">{s.reason}</Body> : null}
              </ListRow>
            ))}
          </View>
        ) : null}
        {rest.length > 0 || query.trim() ? (
          <Label tone="ink3" style={{ marginTop: 16, marginBottom: 4 }}>{query.trim() ? 'Results' : 'Your recipes'}</Label>
        ) : null}
        {query.trim() && rest.length === 0 ? <Body tone="ink2">Nothing matches.</Body> : null}
        {rest.map((r) => (
          <ListRow key={r.recipeId} onPress={() => void p.onPlace(day, r)}>
            <Body>{r.title}</Body>
          </ListRow>
        ))}
      </SheetAvoid>
    </Sheet>
  )
}

/** Swap: three options for that day, one tap each, saved locked. */
function SwapSheet({ row, repos, ...p }: { row: WeekRow; repos: ReturnType<typeof useRepos> } & Handlers) {
  const [top, setTop] = useState<Suggestion[] | null>(null)
  useEffect(() => {
    let live = true
    void suggestionsFor(repos, { weekStart: p.weekStart, day: row.day, today: p.today, now: Date.now(), currentRecipeId: row.recipeId, limit: 3 }).then((s) => live && setTop(s))
    return () => {
      live = false
    }
  }, [repos, row.day, row.recipeId, p.weekStart, p.today])
  return (
    <Sheet visible onClose={p.onClose}>
      <Label tone="ink3" style={{ marginBottom: 8 }}>{`Swap ${row.title}`}</Label>
      {top !== null && top.length === 0 ? <Body tone="ink2">No other recipe fits.</Body> : null}
      {(top ?? []).map((s) => (
        <ListRow key={s.recipeId} onPress={() => void p.onPlace(row.day, s)}>
          <Body>{s.title}</Body>
          {s.reason ? <Body size="secondary" tone="ink2">{s.reason}</Body> : null}
        </ListRow>
      ))}
    </Sheet>
  )
}
