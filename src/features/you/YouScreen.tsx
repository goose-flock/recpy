// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** You: food, kitchen, appearance, cooking, your recipes, about (the shared FlockAbout block, last). No slab; the one exception is the "Delete everything" confirmation. */
import { useCallback, useState } from 'react'
import { Platform, Pressable, TextInput, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import Constants from 'expo-constants'
import { getIcon, isIconSwitchingSupported } from '@goose/app-icons'
import { Body, FlockAbout, Label, Pill, Screen, Segmented, Slab, Switch, useTheme } from '@goose/ui-native'
import { fontFamily } from '@goose/tokens'
import { useDb, useRepos } from '../../app/_db'
import type { Profile } from '../../data/types'
import { exportFileName, exportPaprika } from '../../import/paprika-export'
import { fflateExportCodec } from '../files/codec'
import { files } from '../files/files'
import { TimerAlerts } from '../timers/TimerAlerts'
import { today } from '../shared/clock'
import { routes } from '../shared/nav'
import { publishSettings } from '../shared/settingsStore'
import { clear as clearUnits } from '../shared/unitsChoice'
import { useSettings } from '../shared/useSettings'
import { draft } from '../add/draft'
import { KeyboardAvoid } from '../recipes/KeyboardAvoid'
import { iconLabel } from './iconSets'
import { resetAll } from './resetAll'
import { addChip, DIETS, removeChip } from './chips'

export const WORD_CHECK_NOTE = 'These are word checks on ingredient names, not a safety guarantee. A recipe can hide an allergen in a sauce.'

export function YouScreen() {
  const repos = useRepos()
  const db = useDb()
  const router = useRouter()
  const { palette } = useTheme()
  const { settings, save } = useSettings()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [exported, setExported] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')
  const [icon, setIconId] = useState<string>(() => getIcon())

  useFocusEffect(
    useCallback(() => {
      void repos.profile.getProfile().then(setProfile)
      setIconId(getIcon())
    }, [repos]),
  )

  const saveProfile = async (patch: Partial<Profile>) => setProfile(await repos.profile.saveProfile(patch))

  const exportRecipes = async () => {
    const recipes = await repos.recipes.all()
    if (recipes.length === 0) {
      setExported('Nothing to export yet.')
      return
    }
    const images: Record<string, string> = {}
    for (const r of recipes) {
      if (!r.imageUrl || !files.readImageBase64) continue
      const b64 = await files.readImageBase64(r.imageUrl)
      if (b64) images[r.id] = b64
    }
    await files.shareExport(exportFileName(today()), exportPaprika(recipes, images, fflateExportCodec), 'application/octet-stream')
    setExported(`${recipes.length} ${recipes.length === 1 ? 'recipe' : 'recipes'} exported. The file is a Paprika file; Import a Paprika file brings it back.`)
  }

  const deleteEverything = async () => {
    await resetAll(db, { alerts: TimerAlerts, files })
    publishSettings(await repos.profile.getSettings())
    clearUnits()
    draft.clear()
    setConfirming(false)
    setTyped('')
    setProfile(await repos.profile.getProfile())
    router.replace(routes.tonight())
  }

  if (confirming) {
    const ready = typed.trim().toUpperCase() === 'DELETE'
    return (
      <KeyboardAvoid>
        <Screen
          scroll
          footer={
            ready ? <Slab label="Delete" figure={{ value: 'Everything' }} steps={[44, 28]} onPress={() => void deleteEverything()} /> : <Slab variant="ghost" label="Delete" figure={{ value: 'Type DELETE first' }} steps={[44, 28]} />
          }
        >
          <View style={{ paddingTop: 20 }}>
            <Label tone="ink3">Delete everything</Label>
            <Body size="title" style={{ marginTop: 8 }}>Delete all recipes, plans and cook history on this phone?</Body>
            <Body tone="ink2" style={{ marginTop: 12 }}>This can’t be undone. Export first if you want a copy.</Body>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="Type DELETE"
              placeholderTextColor={palette.ink3}
              accessibilityLabel="Type DELETE to confirm"
              style={{ height: 56, marginTop: 20, borderWidth: 1, borderColor: palette.hair, paddingHorizontal: 16, fontFamily: fontFamily.wordRegular, fontSize: 17, color: palette.ink }}
            />
            <View style={{ marginTop: 20, alignItems: 'flex-start' }}>
              <Pill label="Cancel" onPress={() => (setConfirming(false), setTyped(''))} />
            </View>
          </View>
        </Screen>
      </KeyboardAvoid>
    )
  }

  const version = Constants.expoConfig?.version ?? '2.0.0'

  return (
    <Screen scroll>
      <View style={{ paddingTop: 20, paddingBottom: 8 }}>
        <Label>You</Label>
      </View>

      <Section title="Food">
        <Row label="People you cook for">
          <Segmented
            options={['1', '2', '3', '4', '5', '6'].map((n) => ({ value: n, label: n }))}
            value={String(Math.min(6, Math.max(1, settings.defaultServings)))}
            onChange={(v) => void save({ defaultServings: Number(v) })}
            accessibilityLabel="People you cook for"
          />
        </Row>
        <Row label="Diets">
          <ToggleChips
            values={DIETS}
            selected={profile?.diets ?? []}
            onToggle={(d) => void saveProfile({ diets: (profile?.diets ?? []).includes(d) ? (profile?.diets ?? []).filter((x) => x !== d) : [...(profile?.diets ?? []), d] })}
          />
        </Row>
        <ChipList label="Allergies" values={profile?.allergens ?? []} placeholder="peanuts, shellfish" onChange={(allergens) => void saveProfile({ allergens })} />
        <ChipList label="Dislikes" values={profile?.dislikes ?? []} placeholder="olives, coriander" onChange={(dislikes) => void saveProfile({ dislikes })} />
        <Body size="secondary" tone="ink3" style={{ marginTop: 12 }}>{WORD_CHECK_NOTE}</Body>
      </Section>

      <Section title="Kitchen">
        <Row label="Shopping list units">
          <Segmented
            options={[{ value: 'metric', label: 'Metric' }, { value: 'us', label: 'US' }]}
            value={settings.unitSystem}
            onChange={(v) => void save({ unitSystem: v })}
            accessibilityLabel="Shopping list units"
          />
        </Row>
        <Row label="Week starts on">
          <Segmented
            options={[{ value: '1', label: 'Mon' }, { value: '0', label: 'Sun' }]}
            value={String(settings.weekStartsOn)}
            onChange={(v) => void save({ weekStartsOn: v === '0' ? 0 : 1 })}
            accessibilityLabel="Week starts on"
          />
        </Row>
        <SwitchRow label="Leave staples off the list" hint="Salt, water, cooking oil" value={settings.assumeStaples} onChange={(v) => void save({ assumeStaples: v })} />
      </Section>

      <Section title="Appearance">
        <Row label="Theme">
          <Segmented
            options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
            value={settings.theme}
            onChange={(v) => void save({ theme: v })}
            accessibilityLabel="Theme"
          />
        </Row>
        {isIconSwitchingSupported ? <LinkRow title="App icon" value={iconLabel(icon)} onPress={() => router.push(routes.appIcon())} /> : null}
      </Section>

      <Section title="Cooking">
        <SwitchRow label="Keep the screen on" value={settings.keepAwake} onChange={(v) => void save({ keepAwake: v })} />
        <SwitchRow label="Timers on the lock screen" hint={Platform.OS === 'web' ? 'On Android' : undefined} value={settings.timerNotification} onChange={(v) => void save({ timerNotification: v })} />
        <SwitchRow label="Haptics" value={settings.haptics} onChange={(v) => void save({ haptics: v })} />
      </Section>

      <Section title="Your recipes">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Pill label="Export recipes" onPress={() => void exportRecipes()} />
          <Pill label="Import a Paprika file" onPress={() => router.push(routes.addFile())} />
          <Pill label="Delete everything" onPress={() => setConfirming(true)} />
        </View>
        {exported ? <Body size="secondary" tone="ink2" style={{ marginTop: 12 }}>{exported}</Body> : null}
      </Section>

      <View style={{ marginTop: 32 }}>
        <FlockAbout app="recpy" version={version} />
      </View>
    </Screen>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 32 }}>
      <Label tone="ink3" style={{ marginBottom: 12 }}>{title}</Label>
      {children}
    </View>
  )
}

/** One tappable row: what it is, what it is now, and a chevron. */
function LinkRow({ title, value, onPress }: { title: string; value: string; onPress: () => void }) {
  const { palette } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${value}`}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: pressed ? palette.hair2 : 'transparent' })}
    >
      <Body>{title}</Body>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Body size="secondary" tone="ink2">{value}</Body>
        <Body size="secondary" tone="ink3">›</Body>
      </View>
    </Pressable>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <Body size="secondary" tone="ink2" style={{ marginBottom: 8 }}>{label}</Body>
      {children}
    </View>
  )
}

function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange(v: boolean): void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Body>{label}</Body>
        {hint ? <Body size="secondary" tone="ink3">{hint}</Body> : null}
      </View>
      <Switch value={value} onChange={onChange} accessibilityLabel={label} tone="ink" />
    </View>
  )
}

function ToggleChips({ values, selected, onToggle }: { values: readonly string[]; selected: readonly string[]; onToggle(v: string): void }) {
  const { palette } = useTheme()
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {values.map((v) => {
        const on = selected.includes(v)
        return (
          <Pressable
            key={v}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(v)}
            style={{ minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1, borderColor: on ? palette.invBg : palette.hair, backgroundColor: on ? palette.invBg : 'transparent' }}
          >
            <Body color={on ? palette.invFg : palette.ink}>{v}</Body>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Free chips: type a word (or several, comma separated), tap a chip to remove it. */
function ChipList({ label, values, placeholder, onChange }: { label: string; values: readonly string[]; placeholder: string; onChange(next: string[]): void }) {
  const { palette } = useTheme()
  const [draftText, setDraftText] = useState('')
  const add = () => {
    onChange(addChip(values, draftText))
    setDraftText('')
  }
  return (
    <Row label={label}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: values.length ? 8 : 0 }}>
        {values.map((v) => (
          <Pressable key={v} accessibilityRole="button" accessibilityLabel={`Remove ${v}`} onPress={() => onChange(removeChip(values, v))} style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: palette.hair }}>
            <Body>{`${v}  ×`}</Body>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={draftText}
        onChangeText={setDraftText}
        onSubmitEditing={add}
        onEndEditing={add}
        returnKeyType="done"
        autoCapitalize="none"
        placeholder={placeholder}
        placeholderTextColor={palette.ink3}
        accessibilityLabel={`Add to ${label.toLowerCase()}`}
        style={{ height: 48, borderWidth: 1, borderColor: palette.hair, paddingHorizontal: 16, fontFamily: fontFamily.wordRegular, fontSize: 17, color: palette.ink }}
      />
    </Row>
  )
}
