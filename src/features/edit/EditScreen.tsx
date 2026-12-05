// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Edit: a recipe as text. `?id=` edits, `?draft=1` reviews an unsaved import, no params types a new one. */
import { useEffect, useMemo, useState } from 'react'
import { Image, Pressable, Text, TextInput, View } from 'react-native'
import { useLocalSearchParams, useNavigation, usePreventRemove, useRouter } from 'expo-router'
import { Body, Label, Pill, Screen, Sheet, Slab, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import { useRepos } from '../../app/_db'
import { draft } from '../add/draft'
import { saveImported } from '../add/saveImports'
import { files } from '../files/files'
import { pictureUri } from '../files/images'
import { applyPhoto, pickPhoto, type PhotoChange } from '../files/ownPhoto'
import { routes, type EditParams } from '../shared/nav'
import { KeyboardAvoid } from '../recipes/KeyboardAvoid'
import { Note, TopBar, useGoBack } from '../recipes/parts'
import { emptyFields, fieldsToImported, importedToFields, recipeToText, textToRecipeInput, unsureLines, type EditFields } from './recipeText'

type Loaded = { kind: 'new' | 'edit' | 'draft'; fields: EditFields }

export function EditScreen() {
  const params = useLocalSearchParams<EditParams>()
  const repos = useRepos()
  const router = useRouter()
  const navigation = useNavigation()
  const { palette } = useTheme()
  const goBack = useGoBack(routes.recipes())

  const [loaded, setLoaded] = useState<Loaded | 'missing' | null>(null)
  const [fields, setFields] = useState<EditFields>(emptyFields())
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [discard, setDiscard] = useState<{ run(): void } | null>(null)
  const [original, setOriginal] = useState<EditFields>(emptyFields())
  const [stored, setStored] = useState<string | null>(null)
  const [photo, setPhoto] = useState<PhotoChange>({ kind: 'keep' })
  const [base] = useState(() => (params.draft ? draft.get() : null))

  useEffect(() => {
    let live = true
    void (async () => {
      let l: Loaded | 'missing'
      if (params.draft) {
        l = base ? { kind: 'draft', fields: importedToFields(base) } : 'missing'
      } else if (params.id) {
        const r = await repos.recipes.get(String(params.id))
        l = r ? { kind: 'edit', fields: recipeToText(r) } : 'missing'
        if (r && live) setStored(pictureUri(r.imageUrl))
      } else l = { kind: 'new', fields: emptyFields() }
      if (!live) return
      if (l !== 'missing') {
        setOriginal(l.fields)
        setFields(l.fields)
        setMore(!!(l.fields.prepMinutes || l.fields.cookMinutes))
      }
      setLoaded(l)
    })()
    return () => {
      live = false
    }
  }, [repos, params.id, params.draft, base])

  const dirty = loaded !== null && loaded !== 'missing' && (JSON.stringify(fields) !== JSON.stringify(original) || photo.kind !== 'keep') && !saving
  usePreventRemove(dirty, ({ data }) => setDiscard({ run: () => navigation.dispatch(data.action) }))

  const unsure = useMemo(() => unsureLines(fields.ingredients), [fields.ingredients])
  const set = (k: keyof EditFields) => (v: string) => {
    setError(null)
    setFields((f) => ({ ...f, [k]: v }))
  }
  const setNum = (k: keyof EditFields) => (v: string) => set(k)(v.replace(/\D/g, ''))
  const choosePhoto = async () => {
    const picked = await pickPhoto()
    if (picked) setPhoto({ kind: 'set', photo: picked })
  }
  const shownPhoto = photo.kind === 'set' ? photo.photo.uri : photo.kind === 'remove' ? null : stored

  if (loaded === null) return <Screen><TopBar back="Back" onBack={goBack} /></Screen>
  if (loaded === 'missing') {
    return (
      <Screen>
        <TopBar back="Back" onBack={goBack} />
        <Body size="title" style={{ marginTop: 16 }}>{params.draft ? 'There is nothing to review any more.' : 'This recipe isn’t here any more.'}</Body>
        <View style={{ marginTop: 24, alignItems: 'flex-start' }}>
          <Pill label="Recipes" onPress={() => router.replace(routes.recipes())} />
        </View>
      </Screen>
    )
  }

  const save = async () => {
    const parsed = textToRecipeInput(fields)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }
    setSaving(true)
    try {
      if (loaded.kind === 'draft' && base) {
        const r = fieldsToImported(base, fields)
        if (!r.ok) {
          setError(r.error)
          setSaving(false)
          return
        }
        // a photo chosen here replaces the one on the page
        const picked = photo.kind !== 'keep'
        const { summary, imagesDone } = await saveImported(repos, files, [picked ? { ...r.recipe, imageUrl: null, imageBase64: null } : r.recipe])
        draft.clear()
        const id = summary.recipeIds[0]
        if (id && picked) await applyPhoto(repos, id, photo)
        else await Promise.race([imagesDone, new Promise((res) => setTimeout(res, 4000))])
        if (id) router.replace(routes.recipe(id))
        else setSaving(false)
      } else if (loaded.kind === 'edit' && params.id) {
        await repos.recipes.update(String(params.id), parsed.input)
        await applyPhoto(repos, String(params.id), photo)
        router.back()
      } else {
        const rec = await repos.recipes.create(parsed.input)
        await applyPhoto(repos, rec.id, photo)
        router.replace(routes.recipe(rec.id))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
    }
  }

  const field = (label: string, value: string, onChange: (v: string) => void, opts: { multiline?: boolean; lines?: number; numeric?: boolean; placeholder?: string; hint?: string; width?: number } = {}) => (
    <View style={{ marginTop: 20, width: opts.width }}>
      <Label tone="ink3">{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChange}
        multiline={opts.multiline}
        keyboardType={opts.numeric ? 'number-pad' : 'default'}
        autoCapitalize={opts.multiline ? 'sentences' : 'sentences'}
        placeholder={opts.placeholder}
        placeholderTextColor={palette.ink3}
        accessibilityLabel={label}
        style={{
          marginTop: 8,
          minHeight: opts.multiline ? 24 * (opts.lines ?? 5) : 56,
          borderWidth: 1,
          borderColor: palette.hair,
          paddingHorizontal: 16,
          paddingVertical: 12,
          fontFamily: fontFamily.wordRegular,
          fontSize: 17,
          lineHeight: 24,
          color: palette.ink,
          textAlignVertical: opts.multiline ? 'top' : 'center',
        }}
      />
      {opts.hint ? <Body size="secondary" tone="ink3" style={{ marginTop: 6 }}>{opts.hint}</Body> : null}
    </View>
  )

  return (
    <KeyboardAvoid>
      <Screen scroll footer={<Slab label={saving ? 'Saving' : 'Save recipe'} figure={{ value: fields.title.trim() || 'Untitled' }} steps={[44, 28]} onPress={saving ? undefined : () => void save()} />}>
        <TopBar back={loaded.kind === 'draft' ? 'Add' : 'Back'} onBack={goBack} />
        <Label tone="ink3">{loaded.kind === 'edit' ? 'Edit' : loaded.kind === 'draft' ? 'Review' : 'Type one'}</Label>
        {field('Title', fields.title, set('title'), { placeholder: 'Chicken coconut curry' })}
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {field('Serves', fields.servings, setNum('servings'), { numeric: true, width: 96, hint: 'People, 1 to 99' })}
          {field('Total minutes', fields.totalMinutes, setNum('totalMinutes'), { numeric: true, width: 140 })}
        </View>
        {more ? (
          <View style={{ flexDirection: 'row', gap: 16 }}>
            {field('Prep minutes', fields.prepMinutes, setNum('prepMinutes'), { numeric: true, width: 140 })}
            {field('Cook minutes', fields.cookMinutes, setNum('cookMinutes'), { numeric: true, width: 140 })}
          </View>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setMore(true)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
            <Label tone="ink2">More ›</Label>
          </Pressable>
        )}
        {field('Ingredients', fields.ingredients, set('ingredients'), { multiline: true, lines: 8, placeholder: '600 g chicken thigh\n1 onion, diced', hint: 'One per line. A line like “For the sauce:” starts a group.' })}
        {unsure.length > 0 ? (
          <View style={{ marginTop: 8 }}>
            <Note>Recpy isn’t sure about these lines. They stay as written:</Note>
            {unsure.slice(0, 6).map((l) => (
              <Text key={l} style={{ fontFamily: fontFamily.wordRegular, fontSize: 15, color: palette.ink3, marginTop: 4 }}>{l}</Text>
            ))}
          </View>
        ) : null}
        {field('Steps', fields.steps, set('steps'), { multiline: true, lines: 8, placeholder: 'Cut the chicken.\nSimmer for 15 minutes.', hint: 'One per line. A line starting with # names a section.' })}
        <View style={{ marginTop: 20 }}>
          <Label tone="ink3">Photo</Label>
          <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            {shownPhoto ? <Image accessibilityIgnoresInvertColors accessibilityLabel="Recipe photo" source={{ uri: shownPhoto }} style={{ width: 96, height: 96 }} /> : null}
            <View style={{ gap: 8, alignItems: 'flex-start' }}>
              <Pill label={shownPhoto ? 'Change photo' : 'Choose photo'} onPress={() => void choosePhoto()} />
              {shownPhoto ? <Pill label="Remove photo" onPress={() => setPhoto({ kind: 'remove' })} /> : null}
            </View>
          </View>
          {!shownPhoto && loaded.kind === 'draft' && photo.kind === 'keep' && base?.imageUrl ? <Body size="secondary" tone="ink3" style={{ marginTop: 6 }}>The photo from the page is saved with the recipe.</Body> : null}
        </View>
        {field('Tags', fields.tags, set('tags'), { placeholder: 'dinner, quick' })}
        {field('Notes', fields.notes, set('notes'), { multiline: true, lines: 3 })}
        {error ? <Body tone="warn" style={{ marginTop: 16 }}>{error}</Body> : null}
      </Screen>

      <Sheet visible={discard !== null} onClose={() => setDiscard(null)} scroll={false}>
        <Label tone="ink3">Discard changes?</Label>
        <Body style={{ marginTop: 8 }}>What you changed here isn’t saved.</Body>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 20 }}>
          <Pill label="Keep editing" height={56} onPress={() => setDiscard(null)} />
          <Pill label="Discard" height={56} inverted onPress={() => { const d = discard; setDiscard(null); d?.run() }} />
        </View>
      </Sheet>
    </KeyboardAvoid>
  )
}
