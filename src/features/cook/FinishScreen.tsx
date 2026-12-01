// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Finish: how long it took, one optional note, an own photo, and one
 * slab. No rating UI. Every way out finishes the session through `cook.finish`, clears the timer alerts and goes home.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import { fontFamily, gutter } from '@goose/tokens'
import { Body, ChevronRight, Figure, Label, Pill, Screen, Slab, useTheme } from '@goose/ui-native'
import { useRepos } from '@/app/_db'
import type { CookSession, Recipe } from '@/data/types'
import { attachOwnPhoto, commitOwnPhoto, undoOwnPhoto, type OwnPhoto } from '@/features/files/ownPhoto'
import { nibblLink } from '@/flock/link'
import { logCookInNibbl, loggedCooks } from '@/flock/nibbl'
import { routes } from '@/features/shared/nav'
import { syncTimerAlerts } from '@/features/timers/service'
import { DishTitle, HeaderAction } from './ui'
import { netSubstitutions } from './cookModel'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const UNDO_MS = 5000

/** "Fri 20 Nov · 4 servings" */
export function finishLine(at: number, servings: number): string {
  const d = new Date(at)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} · ${servings} ${servings === 1 ? 'serving' : 'servings'}`
}

/** Whole minutes since the session started, at least 1. */
export function cookedMinutes(startedAt: number, at: number): number {
  return Math.max(1, Math.round((at - startedAt) / 60_000))
}

type Exit = 'done' | 'not-again' | 'close'

export function FinishScreen({ sessionId }: { sessionId: string }) {
  const repos = useRepos()
  const router = useRouter()
  const { palette } = useTheme()
  const [data, setData] = useState<{ session: CookSession; recipe: Recipe } | null>(null)
  const [gone, setGone] = useState(false)
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<OwnPhoto | null>(null)
  const [undoLeft, setUndoLeft] = useState(false)
  const [busy, setBusy] = useState(false)
  const [nibblInstalled, setNibblInstalled] = useState(false)
  const [nibbl, setNibbl] = useState<'idle' | 'sending' | 'sent' | 'rejected'>(() => (loggedCooks.has(sessionId) ? 'sent' : 'idle'))
  const [mountedAt] = useState(() => Date.now())
  const photoRef = useRef<OwnPhoto | null>(null)
  useEffect(() => {
    photoRef.current = photo
  }, [photo])

  useEffect(() => {
    let live = true
    void (async () => {
      const session = await repos.cook.get(sessionId)
      const recipe = session ? await repos.recipes.get(session.recipeId) : null
      if (!live) return
      if (!session || !recipe || session.phase === 'finished' || session.phase === 'abandoned') setGone(true)
      else setData({ session, recipe })
    })()
    return () => {
      live = false
    }
  }, [repos, sessionId])

  useEffect(() => {
    let live = true
    void nibblLink.installed().then((v) => live && setNibblInstalled(v))
    return () => {
      live = false
    }
  }, [])

  const logInNibbl = useCallback(async () => {
    if (nibbl === 'sending' || nibbl === 'sent') return
    setNibbl('sending')
    const r = await logCookInNibbl({ repos, link: nibblLink, done: loggedCooks }, { sessionId, now: Date.now() })
    if (r === 'not_installed') setNibblInstalled(false)
    setNibbl(r === 'sent' || r === 'already' ? 'sent' : 'rejected')
  }, [nibbl, repos, sessionId])

  useEffect(() => {
    if (gone) router.dismissTo(routes.tonight())
  }, [gone, router])

  // the Undo window of a photo: closing it keeps the new picture and deletes the old file
  useEffect(() => {
    if (!photo || !undoLeft) return
    const t = setTimeout(() => {
      setUndoLeft(false)
      void commitOwnPhoto(photo)
    }, UNDO_MS)
    return () => clearTimeout(t)
  }, [photo, undoLeft])

  // leaving with the window still open commits too
  useEffect(
    () => () => {
      const p = photoRef.current
      if (p) void commitOwnPhoto(p)
    },
    [],
  )

  const addPhoto = useCallback(async () => {
    if (!data) return
    const p = await attachOwnPhoto(repos, data.recipe.id)
    if (!p) return
    setPhoto(p)
    setUndoLeft(true)
  }, [data, repos])

  const undoPhoto = useCallback(async () => {
    if (!photo) return
    setUndoLeft(false)
    const p = photo
    setPhoto(null)
    await undoOwnPhoto(repos, p)
  }, [photo, repos])

  const leave = useCallback(
    async (kind: Exit) => {
      if (!data || busy) return
      setBusy(true)
      const { session, recipe } = data
      const notes = note.trim() || null
      const wouldCookAgain = kind === 'not-again' ? false : kind === 'done' && recipe.wouldCookAgain === false ? true : null
      await repos.cook.finish(session.id, { notes, wouldCookAgain, substitutions: netSubstitutions(session.substitutions) })
      if (photoRef.current) {
        await commitOwnPhoto(photoRef.current)
        photoRef.current = null
      }
      await syncTimerAlerts(repos) // the session is closed: the cards and the ring go
      router.dismissTo(routes.tonight())
    },
    [data, busy, note, repos, router],
  )

  if (!data) return <Screen mode="black" />
  const { session, recipe } = data
  const minutes = cookedMinutes(session.startedAt, mountedAt)

  return (
    <Screen
      mode="black"
      style={{ paddingHorizontal: 0 }}
      footer={
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Don't suggest it again"
            onPress={() => void leave('not-again')}
            style={{ minHeight: 56, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: gutter, borderTopWidth: 1, borderColor: palette.hair, backgroundColor: palette.ground }}
          >
            <Label tone="ink2">Don&apos;t suggest it again</Label>
          </Pressable>
          <Slab inset label="Done" figure={{ value: 'Keep it in the rotation' }} steps={[44, 28]} onPress={() => void leave('done')} />
        </View>
      }
    >
      <View style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: gutter, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label tone="ink">Finished</Label>
          <HeaderAction label="Close" onPress={() => void leave('close')} />
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <Label style={{ marginTop: 32 }}>Cooked in</Label>
          <View style={{ marginTop: 12 }}>
            <Figure value={String(minutes)} unit="min" size="current" weight="semibold" />
          </View>
          <DishTitle title={recipe.title} style={{ marginTop: 28 }} />
          <Body tone="ink2" style={{ marginTop: 8 }}>
            {finishLine(session.startedAt, session.servings)}
          </Body>

          <View style={{ marginTop: 28, borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.hair, paddingTop: 16, paddingBottom: 8 }}>
            <Label>Note for next time · optional</Label>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="What would you change?"
              placeholderTextColor={palette.ink3}
              accessibilityLabel="Note for next time, optional"
              multiline
              style={{ minHeight: 56, paddingVertical: 10, fontSize: 17, lineHeight: 24, fontFamily: fontFamily.wordRegular, color: palette.ink, textAlignVertical: 'top' }}
            />
          </View>

          {nibblInstalled ? (
            <View style={{ marginTop: 16, alignItems: 'flex-start' }}>
              <Pill
                label={nibbl === 'sending' ? 'Logging…' : nibbl === 'sent' ? 'Logged' : 'Log in Nibbl'}
                onPress={nibbl === 'sending' || nibbl === 'sent' ? undefined : () => void logInNibbl()}
              />
              {nibbl === 'sent' ? (
                <Body size="secondary" tone="ink2" style={{ marginTop: 8 }}>Logged in Nibbl</Body>
              ) : null}
              {nibbl === 'rejected' ? (
                <Body size="secondary" tone="ink2" style={{ marginTop: 8 }}>Nibbl did not take it. Open Nibbl once, then try again.</Body>
              ) : null}
            </View>
          ) : null}

          {photo ? (
            <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Label tone="ink2">Photo added</Label>
              {undoLeft ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Undo, photo added" onPress={() => void undoPhoto()} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
                  <Label tone="ink">Undo</Label>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel="Add a photo" onPress={() => void addPhoto()} style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Label tone="ink2">Add a photo</Label>
              <ChevronRight size={14} color={palette.ink3} />
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Screen>
  )
}
