// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Add: one field, "Paste a link or a recipe". It reads what was pasted and goes straight to a preview with one Save slab. */
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Image, Keyboard, Linking, Pressable, TextInput, View } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { Body, Label, Pill, Screen, Slab, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import { emptyRecipe } from '../../import/types'
import { splitInstructionText } from '../../import/steps'
import { readClipboardText } from '../shared/clipboard'
import { routes, type AddParams } from '../shared/nav'
import { StatRow } from '../shared/StatRow'
import { KeyboardAvoid } from '../recipes/KeyboardAvoid'
import { QuietLink, TopBar, useGoBack } from '../recipes/parts'
import { classifyPaste, socialName, socialHost, type Classified } from './classify'
import { hostOf } from './extractUrl'
import { draft } from './draft'
import { chosenRecipe, type FlowState } from './importFlow'
import { pageHandoff } from './pageHandoff'
import { previewFacts } from './previewFacts'
import { useAddFlow } from './useAddFlow'
import { DishTitle } from '../cook/ui'

const kindLabel = (c: Classified): string | null => (c.kind === 'link' ? 'Pasted · link' : c.kind === 'caption' ? 'Pasted · caption' : c.kind === 'recipe' ? 'Pasted · recipe' : null)

const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)

export function AddScreen() {
  const params = useLocalSearchParams<AddParams>()
  const router = useRouter()
  const { palette } = useTheme()
  const goBack = useGoBack(routes.recipes())
  const flow = useAddFlow()
  const { state } = flow
  const incoming = params.url ?? params.text ?? ''
  const [text, setText] = useState(incoming)
  const [focus, setFocus] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const prev = useRef(incoming)
  const [clipEmpty, setClipEmpty] = useState(false)
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)

  const classified = classifyPaste(text)

  // shared in or pasted from the clipboard: the route params fill the field and start reading at once
  useEffect(() => {
    if (incoming) flow.inputText(incoming, params.url !== undefined ? 'shared' : 'pasted')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // coming back from "Open the page": it hands over what the browser read
  useFocusEffect(
    useCallback(() => {
      const h = pageHandoff.take()
      if (h) flow.dispatch({ type: 'page-html', url: h.url, html: h.html, finalUrl: h.finalUrl })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  )

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  // a saved recipe opens its page, in place of Add
  useEffect(() => {
    if (state.name === 'saved') router.replace(routes.recipe(state.recipeId))
  }, [state, router])

  // A paste (or a shared link) that reads into a recipe puts the keyboard away, so the whole preview is on screen.
  const wasPasted = useRef(Boolean(incoming))
  useEffect(() => {
    if (wasPasted.current && (state.name === 'preview' || state.name === 'choose' || state.name === 'duplicate')) Keyboard.dismiss()
  }, [state.name])

  const onChange = (next: string) => {
    const pasted = Math.abs(next.length - prev.current.length) > 5
    wasPasted.current = pasted
    prev.current = next
    setText(next)
    if (timer.current) clearTimeout(timer.current)
    // read at once on a paste, 300 ms after typing stops
    if (pasted || next.trim() === '') flow.inputText(next)
    else timer.current = setTimeout(() => flow.inputText(next), 300)
  }

  const clear = () => {
    prev.current = ''
    setText('')
    flow.dispatch({ type: 'clear' })
    inputRef.current?.focus()
  }

  const pasteInstead = () => {
    clear()
  }

  const pasteFromClipboard = async () => {
    let clip = ''
    try {
      clip = await readClipboardText()
    } catch {
      // nothing to paste
    }
    if (clip.trim()) {
      setClipEmpty(false)
      onChange(clip)
    } else {
      setClipEmpty(true)
      inputRef.current?.focus()
    }
  }

  const typeInstead = () => {
    const r = emptyRecipe('text')
    r.steps = splitInstructionText(text).map((t) => ({ section: null, text: t, timers: [] }))
    draft.hold(r)
    router.push(routes.edit({ draft: true }))
  }

  const reviewFirst = () => {
    const r = chosenRecipe(state)
    if (!r) return
    draft.hold(r)
    router.push(routes.edit({ draft: true }))
  }

  const preview = state.name === 'preview' ? state.preview : null

  // ── the slab and the quiet link above it, per state ──
  let footer: ReactNode
  if (state.name === 'idle') {
    footer = <Slab label="Add" figure={{ value: 'Paste from clipboard' }} steps={[44, 28]} onPress={pasteFromClipboard} />
  } else if (state.name === 'preview' || state.name === 'choose') {
    const r = chosenRecipe(state)!
    const f = previewFacts(r)
    footer = (
      <View>
        {preview ? (
          <View style={{ borderTopWidth: 1, borderTopColor: palette.hair2, paddingHorizontal: 20, alignItems: 'flex-end' }}>
            <QuietLink label={preview.origin === 'shared' ? 'Edit first ›' : 'Review first ›'} onPress={reviewFirst} />
          </View>
        ) : null}
        <Slab
          label={state.name === 'choose' ? 'Save' : `Save · ${f.ingredients} ${f.ingredients === 1 ? 'ingredient' : 'ingredients'} · ${f.steps} ${f.steps === 1 ? 'step' : 'steps'}`}
          figure={{ value: r.title }}
          steps={[44, 28]}
          onPress={() => void flow.save()}
        />
      </View>
    )
  } else if (state.name === 'duplicate') {
    footer = <Slab label="Open" figure={{ value: state.title }} steps={[44, 28]} onPress={() => router.replace(routes.recipe(state.recipeId))} />
  } else if (state.name === 'caption-needed') {
    footer = <Slab variant="ghost" label="Save" figure={{ value: 'Waiting for the caption' }} steps={[44, 28]} />
  } else if (state.name === 'saving' || state.name === 'saved') {
    footer = <Slab variant="ghost" label="Save" figure={{ value: 'Saving' }} steps={[44, 28]} />
  }

  return (
    <KeyboardAvoid>
      <Screen scroll footer={footer}>
        <TopBar back="Recipes" onBack={goBack} action="Type one" onAction={() => router.push(routes.edit())} />
        <Label tone="ink3">Add</Label>
        <DishTitle title="Paste a link or a recipe" style={{ marginTop: 8 }} />

        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={onChange}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          multiline
          numberOfLines={6}
          autoFocus={!params.url && !params.text}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://… or the text of a recipe"
          placeholderTextColor={palette.ink3}
          accessibilityLabel="Link or recipe text"
          style={{
            marginTop: 20,
            minHeight: 144,
            maxHeight: 240,
            borderWidth: 1,
            borderColor: focus ? palette.ink2 : palette.hair,
            paddingHorizontal: 16,
            paddingVertical: 14,
            fontFamily: fontFamily.wordRegular,
            fontSize: 17,
            lineHeight: 24,
            color: palette.ink,
            textAlignVertical: 'top',
          }}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
          {kindLabel(classified) ? <Label tone="ink3">{kindLabel(classified)}</Label> : clipEmpty && text.length === 0 ? <Label tone="ink3">The clipboard is empty</Label> : <View />}
          {text.length > 0 ? <QuietLink label="Clear" onPress={clear} tone="ink2" /> : null}
        </View>

        <View style={{ height: 1, backgroundColor: palette.hair2, marginTop: 4, marginBottom: 20 }} />
        <Result state={state} thumb={flow.thumb} onCancel={() => flow.dispatch({ type: 'cancel' })} onRetry={() => flow.dispatch({ type: 'retry' })} onOpenPage={(u) => router.push(routes.page(u))} onPasteInstead={pasteInstead} onTypeInstead={typeInstead} onSelect={(i) => flow.dispatch({ type: 'select', index: i })} />
      </Screen>
    </KeyboardAvoid>
  )
}

function Result({ state, thumb, onCancel, onRetry, onOpenPage, onPasteInstead, onTypeInstead, onSelect }: {
  state: FlowState
  thumb: string | null
  onCancel(): void
  onRetry(): void
  onOpenPage(url: string): void
  onPasteInstead(): void
  onTypeInstead(): void
  onSelect(index: number): void
}) {
  const { palette } = useTheme()
  const pills = (items: Array<{ label: string; onPress(): void }>) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 20 }}>
      {items.map((p) => (
        <Pill key={p.label} label={p.label} onPress={p.onPress} />
      ))}
    </View>
  )

  switch (state.name) {
    case 'idle':
      return null
    case 'fetching':
      return (
        <View>
          <Body tone="ink2">{`Reading ${hostOf(state.url)}…`}</Body>
          {pills([{ label: 'Cancel', onPress: onCancel }])}
        </View>
      )
    case 'web':
      return <Body tone="ink2">Link import works in the Android app. Paste the recipe text here.</Body>
    case 'unreadable-text':
      return (
        <View>
          <Body>Recpy couldn’t find ingredients and steps in this text.</Body>
          {pills([{ label: 'Type it instead', onPress: onTypeInstead }])}
        </View>
      )
    case 'caption-needed': {
      const host = socialHost(state.url) ?? state.host
      const name = socialName(host)
      return (
        <View>
          <Label tone="ink2">{`${name} link`}</Label>
          <Body style={{ marginTop: 12 }}>{host === 'instagram' ? 'Instagram shows Recpy a login page, so a link alone can’t be read.' : `${name} doesn’t show Recpy the whole caption.`}</Body>
          <Body tone="ink2" style={{ marginTop: 12 }}>Open the post, copy its caption, then paste it here.</Body>
          {pills([{ label: 'Open the post', onPress: () => void Linking.openURL(state.url) }])}
        </View>
      )
    }
    case 'no-data':
      return (
        <View>
          <Body>This page has no recipe data Recpy can read.</Body>
          {pills([{ label: 'Open the page', onPress: () => onOpenPage(state.url) }, { label: 'Paste text instead', onPress: onPasteInstead }])}
        </View>
      )
    case 'blocked':
      return (
        <View>
          <Body>{`The site didn’t let Recpy read it${state.status ? ` (${state.status})` : ''}.`}</Body>
          {pills([{ label: 'Open the page', onPress: () => onOpenPage(state.url) }, { label: 'Paste text instead', onPress: onPasteInstead }])}
        </View>
      )
    case 'unreachable':
      return (
        <View>
          <Body>Couldn’t reach the site. Check your connection, or paste the recipe text.</Body>
          {pills([{ label: 'Retry', onPress: onRetry }])}
        </View>
      )
    case 'failed': {
      const line = state.reason === 'too-large' ? 'The page is too large to read.' : state.reason === 'not-html' ? 'That link isn’t a web page.' : state.reason === 'timeout' ? 'The page took too long.' : `The page couldn’t be read${state.status ? ` (${state.status})` : ''}.`
      return (
        <View>
          <Body>{line}</Body>
          {pills([{ label: 'Retry', onPress: onRetry }, { label: 'Paste text instead', onPress: onPasteInstead }])}
        </View>
      )
    }
    case 'duplicate':
      return (
        <View>
          <Label tone="ink3">Already in your recipes</Label>
          <DishTitle title={state.title} style={{ marginTop: 8 }} />
        </View>
      )
    case 'choose':
      return (
        <View>
          <Label tone="ink3">Found {state.recipes.length} recipes on this page</Label>
          {state.recipes.map((r, i) => (
            <View key={`${r.title}-${i}`} style={{ borderTopWidth: 1, borderTopColor: palette.hair2, marginTop: i === 0 ? 12 : 0 }}>
              <ChoiceRow title={r.title} detail={`${r.ingredients.length} ingredients · ${r.steps.length} steps`} selected={state.selected === i} onPress={() => onSelect(i)} />
            </View>
          ))}
        </View>
      )
    case 'preview': {
      const r = state.preview.recipe
      const f = previewFacts(r)
      const notes = [...state.preview.notes, ...r.warnings.map(cap), ...(r.servings === null ? ['No yield on the page; set to 4 servings'] : [])]
      const shared = state.preview.origin === 'shared'
      return (
        <View>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Label tone="ink3">{shared ? 'Save to Recpy' : 'Found'}</Label>
              <DishTitle title={r.title} narrow={Boolean(thumb)} style={{ marginTop: 8 }} />
              {r.sourceUrl ? <Body tone="ink2" style={{ marginTop: 8 }}>{hostOf(r.sourceUrl)}</Body> : null}
            </View>
            {thumb ? <Image accessibilityIgnoresInvertColors source={{ uri: thumb }} style={{ width: 96, height: 96 }} /> : null}
          </View>
          <View style={{ marginTop: 20 }}>
            <StatRow
              cells={[
                { value: f.minutes ? String(f.minutes) : '—', label: 'Min' },
                { value: f.servings ? String(f.servings) : '—', label: 'Serves' },
                { value: String(f.steps), label: 'Steps' },
                { value: String(f.ingredients), label: 'Ingredients' },
              ]}
            />
          </View>
          <Body tone="ink2" style={{ marginTop: 16 }} numberOfLines={3}>
            {f.firstIngredients.join(' · ')}
            {f.more > 0 ? <Body color={palette.ink}>{` · +${f.more} more`}</Body> : null}
          </Body>
          <View style={{ marginTop: 12, gap: 6 }}>
            <Bullet>{f.checkLine}</Bullet>
            {notes.map((n) => (
              <Bullet key={n}>{n}</Bullet>
            ))}
          </View>
        </View>
      )
    }
    case 'saving':
    case 'saved':
      return <Body tone="ink2">Saving…</Body>
  }
}

function Bullet({ children }: { children: string }) {
  const { palette } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: palette.ink3, marginTop: 9 }} />
      <Body tone="ink2" style={{ flex: 1 }}>{children}</Body>
    </View>
  )
}

function ChoiceRow({ title, detail, selected, onPress }: { title: string; detail: string; selected: boolean; onPress(): void }) {
  const { palette } = useTheme()
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress} style={{ minHeight: 64, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: palette.ink, backgroundColor: selected ? palette.ink : 'transparent' }} />
      <View style={{ flex: 1 }}>
        <Body strong={selected}>{title}</Body>
        <Body size="secondary" tone="ink2">{detail}</Body>
      </View>
    </Pressable>
  )
}
