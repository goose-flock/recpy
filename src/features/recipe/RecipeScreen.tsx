// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Recipe: the recipe as a cook reads it, with servings, units, the method and what to do next. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Image, Linking, Pressable, Share, Text, TextInput, View } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { Body, Figure, Label, Pill, Screen, Segmented, Sheet, Slab, Stepper, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import { useRepos } from '../../app/_db'
import type { RemoveReceipt } from '../../data/repo/recipe'
import type { Recipe } from '../../data/types'
import { syncTimerAlerts } from '../timers/service'
import { files } from '../files/files'
import { pictureUri } from '../files/images'
import { addDays, dayOfWeek, weekDays, weekStartOf } from '../../plan/dates'
import { today as todayOf } from '../shared/clock'
import { routes, type RecipeParams } from '../shared/nav'
import { StepText } from '../shared/StepText'
import { get as getUnits, set as setUnits } from '../shared/unitsChoice'
import { UNITS_MODES, UNITS_OPTIONS, type UnitsMode } from '../shared/units'
import { useSettings } from '../shared/useSettings'
import { KeyboardAvoid, SheetAvoid } from '../recipes/KeyboardAvoid'
import { ListRow, TopBar, useGoBack } from '../recipes/parts'
import { anyApprox, historyLine, ingredientRows, macrosLine, methodRows, ratingLine, recipeToInput, shareText, sourceLabel, totalMinutes } from './recipeModel'
import { SharedText } from '../add/sharedText'
import { DishTitle } from '@/features/cook/ui'

type Note = { id: string; at: number; text: string }
type Cooked = { id: string; completedAt: number | null; notes: string | null; startedAt: number }

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayText = (day: string): string => `${DAY_NAMES[dayOfWeek(day)]} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`

export function RecipeScreen() {
  const params = useLocalSearchParams<RecipeParams>()
  const id = String(params.id ?? '')
  const router = useRouter()
  const repos = useRepos()
  const { settings } = useSettings()
  const { palette } = useTheme()
  const goBack = useGoBack(routes.recipes())

  const [recipe, setRecipe] = useState<Recipe | null | undefined>(undefined)
  const [notes, setNotes] = useState<Note[]>([])
  const [history, setHistory] = useState<Cooked[]>([])
  const [servings, setServings] = useState<number | null>(null)
  const [mode, setMode] = useState<UnitsMode>(() => (UNITS_MODES.includes(params.units as UnitsMode) ? (params.units as UnitsMode) : getUnits(id)))
  const [sheet, setSheet] = useState<'note' | 'week' | null>(null)
  const [draft, setDraft] = useState('')
  const [added, setAdded] = useState<string | null>(null)
  const [deleted, setDeleted] = useState<Recipe | null>(null)
  const receiptRef = useRef<RemoveReceipt | null>(null)
  const deletedRef = useRef<Recipe | null>(null)

  const load = useCallback(async () => {
    const r = await repos.recipes.get(id)
    setRecipe(r)
    if (r) {
      setServings((s) => s ?? r.servings)
      setNotes(await repos.recipes.notes(id))
      setHistory(await repos.cook.history(id, 20))
    }
  }, [repos, id])

  useFocusEffect(
    useCallback(() => {
      if (!deletedRef.current) void load()
    }, [load]),
  )

  // leaving a deleted recipe's screen by any route ends its Undo window
  useEffect(
    () => () => {
      const d = deletedRef.current
      if (d?.imageUrl) void files.removeImage(d.imageUrl)
    },
    [],
  )

  if (deleted) return <DeletedView recipe={deleted} onUndo={async () => {
    // the same recipe comes back (id, favourite, cook stats, plan entries, session); the in-memory copy is the fallback
    const receipt = receiptRef.current
    let backId = deleted.id
    if (!(receipt && (await repos.recipes.restore(receipt))) && !(await repos.recipes.get(deleted.id))) {
      const back = await repos.recipes.create(recipeToInput(deleted))
      backId = back.id
      if (deleted.favorite) await repos.recipes.setFavorite(back.id, true)
      if (deleted.wouldCookAgain !== null) await repos.recipes.setWouldCookAgain(back.id, deleted.wouldCookAgain)
    }
    receiptRef.current = null
    deletedRef.current = null
    setDeleted(null)
    void syncTimerAlerts(repos).catch(() => undefined)
    router.replace(routes.recipe(backId))
  }} onExpire={() => {
    if (deleted.imageUrl) void files.removeImage(deleted.imageUrl)
    deletedRef.current = null
    router.replace(routes.recipes())
  }} />

  if (recipe === undefined) return <Screen><TopBar back="Recipes" onBack={goBack} /></Screen>
  if (recipe === null) {
    return (
      <Screen>
        <TopBar back="Recipes" onBack={goBack} />
        <Body size="title" style={{ marginTop: 16 }}>This recipe isn’t here any more.</Body>
        <View style={{ marginTop: 24, alignItems: 'flex-start' }}>
          <Pill label="Recipes" onPress={() => router.replace(routes.recipes())} />
        </View>
      </Screen>
    )
  }

  const people = servings ?? recipe.servings
  const minutes = totalMinutes(recipe)
  const rows = ingredientRows(recipe, people, mode)
  const method = methodRows(recipe, people, mode)
  const macros = macrosLine(recipe)
  const src = sourceLabel(recipe)
  const picture = pictureUri(recipe.imageUrl)
  const cooked = historyLine(recipe.cookCount, recipe.lastCookedAt)
  const rating = ratingLine(recipe)
  const lastNotes = history.filter((h) => h.notes).slice(0, 3)

  const chooseMode = (m: UnitsMode) => {
    setMode(m)
    setUnits(id, m)
  }

  const saveNote = async () => {
    const t = draft.trim()
    if (t) await repos.recipes.addNote(id, t)
    setDraft('')
    setSheet(null)
    setNotes(await repos.recipes.notes(id))
  }

  const addToWeek = async (day: string) => {
    const plan = await repos.plans.ensureWeek(weekStartOf(day, settings.weekStartsOn), settings.defaultServings)
    await repos.plans.setEntry(plan.id, { day, recipeId: id, servings: people, locked: true })
    setSheet(null)
    setAdded(dayText(day))
  }

  const remove = async () => {
    receiptRef.current = await repos.recipes.remove(id)
    void syncTimerAlerts(repos).catch(() => undefined)
    deletedRef.current = recipe
    setDeleted(recipe)
  }

  const todayDay = todayOf()
  const thisWeek = weekStartOf(todayDay, settings.weekStartsOn)
  const dayChoices = [...weekDays(thisWeek), ...weekDays(addDays(thisWeek, 7))].filter((d) => d >= todayDay)

  return (
    <KeyboardAvoid>
      <Screen
        scroll
        footer={<Slab label={minutes ? `Cook · ${minutes} min` : 'Cook'} figure={{ value: 'Prep and cook' }} steps={[44, 28]} onPress={() => router.push(routes.cook(id, { servings: people, units: mode }))} />}
      >
        <TopBar back="Recipes" onBack={goBack} action="Edit" onAction={() => router.push(routes.edit({ id }))} />

        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            {src.url ? (
              <Pressable accessibilityRole="link" accessibilityLabel={`Open ${src.text} in the browser`} onPress={() => void Linking.openURL(src.url as string)} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Label tone="ink3">{src.text}</Label>
              </Pressable>
            ) : (
              <View style={{ minHeight: 44, justifyContent: 'center' }}>
                <Label tone="ink3">{src.text}</Label>
              </View>
            )}
            {recipe.author ? <Body size="secondary" tone="ink2">{recipe.author}</Body> : null}
            <DishTitle title={recipe.title} narrow={Boolean(picture)} style={{ marginTop: 4 }} />
          </View>
          {picture ? <Image accessibilityIgnoresInvertColors source={{ uri: picture }} style={{ width: 96, height: 96, marginTop: 8 }} /> : null}
        </View>

        {/* servings, stepper, total time */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 20, gap: 12 }}>
          <Figure size="row" value={String(people)} />
          <Label tone="ink3">Serves</Label>
          <Stepper value={people} min={1} max={99} onChange={setServings} decrementLabel="Fewer servings" incrementLabel="More servings" />
          <View style={{ flex: 1 }} />
          {minutes ? <Label tone="ink3">{`${minutes} min`}</Label> : null}
        </View>

        {/* units */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16, gap: 12 }}>
          <Segmented options={UNITS_OPTIONS} value={mode} onChange={chooseMode} accessibilityLabel="Units" />
          {anyApprox(rows) ? (
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <Label tone="ink3">≈ approx. converted</Label>
            </View>
          ) : null}
        </View>

        {/* ingredients */}
        <View style={{ marginTop: 16 }}>
          {rows.map((row) => (
            <View key={row.id}>
              {row.heading ? <Label tone="ink3" style={{ marginTop: 20, marginBottom: 4 }}>{row.heading}</Label> : null}
              <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: palette.hair, paddingVertical: 10, minHeight: 52 }}>
                <View style={{ width: 128, flexDirection: 'row', alignItems: 'flex-start' }}>
                  {row.amount.approx ? <Text style={{ fontFamily: fontFamily.wordRegular, fontSize: 20, lineHeight: 34, color: palette.ink3, marginRight: 2 }}>≈</Text> : null}
                  {row.amount.text ? <Figure size="list" value={row.amount.text} unit={row.amount.unit || undefined} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <Body>{row.name}</Body>
                    {row.check ? (
                      <Pressable accessibilityRole="button" accessibilityLabel="Check this line, open Edit" onPress={() => router.push(routes.edit({ id }))} hitSlop={8} style={{ backgroundColor: palette.invBg, paddingHorizontal: 8, height: 24, justifyContent: 'center' }}>
                        <Text style={{ fontFamily: fontFamily.labelSemiBold, fontSize: 11, letterSpacing: 0.9, color: palette.invFg }}>CHECK</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {row.sub ? <Body size="secondary" tone="ink2">{row.sub}</Body> : null}
                </View>
              </View>
            </View>
          ))}
        </View>

        {macros ? <Body size="secondary" tone="ink2" style={{ marginTop: 12 }}>{macros}</Body> : null}

        {/* method */}
        {method.length > 0 ? (
          <View style={{ marginTop: 32 }}>
            <Label tone="ink3" style={{ marginBottom: 8 }}>Method</Label>
            {method.map((m) => (
              <View key={m.id}>
                {m.section ? <Label tone="ink3" style={{ marginTop: 16, marginBottom: 4 }}>{m.section}</Label> : null}
                <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: palette.hair2, paddingVertical: 14 }}>
                  <View style={{ width: 36, paddingTop: 4 }}>
                    <Label tone="ink3">{m.n}</Label>
                  </View>
                  <View style={{ flex: 1 }}>
                    <StepText segments={m.segments} size={17} tone="ink2" underlineTimers />
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* notes and history */}
        {recipe.wouldCookAgain === false ? (
          <View style={{ marginTop: 24, gap: 12, alignItems: 'flex-start' }}>
            <Body tone="ink2">Tonight won’t suggest it.</Body>
            <Pill label="Suggest again" onPress={async () => { await repos.recipes.setWouldCookAgain(id, null); await load() }} />
          </View>
        ) : null}

        <View style={{ marginTop: 32 }}>
          <Label tone="ink3" style={{ marginBottom: 8 }}>Notes</Label>
          {recipe.notes ? <Body tone="ink2" style={{ marginBottom: 8 }}>{recipe.notes}</Body> : null}
          {notes.map((n) => (
            <Body key={n.id} tone="ink2" style={{ marginBottom: 8 }}>{n.text}</Body>
          ))}
          <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
            <Pill label="Add a note" onPress={() => setSheet('note')} />
          </View>
        </View>

        {cooked || rating ? (
          <View style={{ marginTop: 24 }}>
            {cooked ? <Body tone="ink2">{cooked}</Body> : null}
            {lastNotes.map((h) => (
              <Body key={h.id} size="secondary" tone="ink3">{h.notes}</Body>
            ))}
            {rating ? <Body size="secondary" tone="ink3">{rating}</Body> : null}
          </View>
        ) : null}

        {/* more */}
        <View style={{ marginTop: 32 }}>
          <Label tone="ink3" style={{ marginBottom: 12 }}>More</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <Pill label={recipe.favorite ? 'Unfavourite' : 'Favourite'} onPress={async () => { await repos.recipes.setFavorite(id, !recipe.favorite); await load() }} />
            <Pill label="Add to week" onPress={() => { setAdded(null); setSheet('week') }} />
            <Pill label="Share as text" onPress={() => {
              const message = shareText(recipe, people, mode)
              if (!SharedText.shareWithoutSelf(message, recipe.title)) void Share.share({ message, title: recipe.title })
            }} />
            <Pill label="Delete" onPress={() => void remove()} />
          </View>
          {added ? <Body size="secondary" tone="ink2" style={{ marginTop: 12 }}>{`Added to ${added}.`}</Body> : null}
        </View>
      </Screen>

      <Sheet visible={sheet === 'note'} onClose={() => setSheet(null)} scroll={false}>
        <SheetAvoid>
          <Label tone="ink3">Add a note</Label>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            autoFocus
            placeholder="What would you change?"
            placeholderTextColor={palette.ink3}
            accessibilityLabel="Note"
            style={{ minHeight: 96, marginTop: 12, padding: 12, borderWidth: 1, borderColor: palette.hair, fontFamily: fontFamily.wordRegular, fontSize: 17, color: palette.ink, textAlignVertical: 'top' }}
          />
          <View style={{ marginTop: 16, alignItems: 'flex-start' }}>
            <Pill label="Save note" inverted height={56} onPress={() => void saveNote()} />
          </View>
        </SheetAvoid>
      </Sheet>

      <Sheet visible={sheet === 'week'} onClose={() => setSheet(null)}>
        <Label tone="ink3" style={{ marginBottom: 8 }}>Add to week</Label>
        {dayChoices.map((d) => (
          <ListRow key={d} onPress={() => void addToWeek(d)} accessibilityLabel={`Add to ${dayText(d)}`}>
            <Body>{dayText(d)}</Body>
          </ListRow>
        ))}
      </Sheet>
    </KeyboardAvoid>
  )
}

/** The Undo window after Delete: the recipe stays in memory for 5 s. */
function DeletedView({ recipe, onUndo, onExpire }: { recipe: Recipe; onUndo: () => void; onExpire: () => void }) {
  return (
    <Screen
      footer={<Slab variant="ghost" label="Deleted" figure={{ value: 'Back to recipes' }} steps={[44, 28]} onPress={onExpire} undo={{ label: `${recipe.title} deleted`, onUndo, onExpire }} />}
    >
      <TopBar />
      <Label tone="ink3">Recipe</Label>
      <Body size="title" style={{ marginTop: 8 }}>{`${recipe.title} is deleted.`}</Body>
    </Screen>
  )
}
