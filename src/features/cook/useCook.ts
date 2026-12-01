// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The state and the actions behind the Cook screen. One place reads the recipe, the open session, its
 * timers and last time; every action writes through the repositories and ends with `syncTimerAlerts`, so the system
 * cards and the ring follow. Screens stay thin over this.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { heavy } from '@goose/ui-native'
import { useRepos } from '@/app/_db'
import type { CookSession, CookTimer, Recipe } from '@/data/types'
import { scaleIngredients } from '@/plan/scale'
import { remainingSec } from '@/cook/timers'
import { amountsWritten, stepSegments, type StepSegment } from '@/features/shared/stepSegments'
import { ingredientsForStep } from '@/features/shared/stepIngredients'
import { displayAmount, type UnitsMode } from '@/features/shared/units'
import * as unitsChoice from '@/features/shared/unitsChoice'
import { acknowledgeTimers, acknowledgedTimers, notifyTimersChanged, onTimersChanged, syncTimerAlerts } from '@/features/timers/service'
import { TimerAlerts } from '@/features/timers/TimerAlerts'
import { liveTimers, netSubstitutions, timerRows, type LiveTimer, type TimerRow } from './cookModel'
import { ingredientNote, lastTime, type LastTime } from './lastTime'
import { useNow } from './useNow'

export interface CookParamsIn {
  recipeId: string
  entry?: string
  servings?: string
  units?: UnitsMode
}

export type CookLoad =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ended' }
  | { status: 'ready'; recipe: Recipe; session: CookSession; timers: CookTimer[]; last: LastTime | null }

export interface PrepIngredient {
  id: string
  /** What the row shows: the swap's replacement, or the ingredient. */
  name: string
  /** "for lime" when the row shows a swap. */
  swappedFrom: string | null
  amount: string
  unit: string
  approx: boolean
  from: string | null
  /** "less fish sauce" */
  lastNote: string | null
  optional: boolean
  original: string
}

export function useCook(params: CookParamsIn) {
  const repos = useRepos()
  const { recipeId } = params
  const [load, setLoad] = useState<CookLoad>({ status: 'loading' })
  const [mode, setModeState] = useState<UnitsMode>(params.units ?? 'written')
  const [notifDenied, setNotifDenied] = useState(false)
  const paramsRef = useRef(params)
  useEffect(() => {
    paramsRef.current = params
  })
  const firedRef = useRef(new Set<string>())
  const sessionRef = useRef<string | null>(null)

  const reload = useCallback(async () => {
    const p = paramsRef.current
    const recipe = await repos.recipes.get(p.recipeId)
    if (!recipe) {
      // the recipe is gone: whatever was open for it stops
      const open = await repos.cook.active()
      if (open && open.recipeId === p.recipeId) await repos.cook.abandon(open.id)
      await syncTimerAlerts(repos)
      setLoad({ status: 'missing' })
      return
    }
    // start (or resume) once; later reads follow that session, so a finished one is never restarted by a late reload
    let session: CookSession | null
    if (sessionRef.current) {
      session = await repos.cook.get(sessionRef.current)
      if (!session || session.phase === 'finished' || session.phase === 'abandoned') {
        setLoad({ status: 'ended' })
        return
      }
    } else {
      const wanted = p.servings ? Number(p.servings) : undefined
      session = await repos.cook.start({ recipeId: p.recipeId, entryId: p.entry, servings: wanted && wanted > 0 ? wanted : undefined })
      sessionRef.current = session.id
    }
    const timers = await repos.cook.sessionTimers(session.id)
    const previous = (await repos.cook.history(p.recipeId, 1))[0]
    const last = previous ? lastTime(previous, await repos.cook.sessionTimers(previous.id), recipe) : null
    setLoad({ status: 'ready', recipe, session, timers, last })
  }, [repos])

  useEffect(() => {
    void reload()
    return onTimersChanged(() => void reload())
  }, [reload])

  const ready = load.status === 'ready' ? load : null
  const hasRunning = !!ready?.timers.some((t) => t.status === 'running')
  const now = useNow(hasRunning, 1000)

  const live = useMemo<LiveTimer[]>(() => (ready ? liveTimers(ready.timers, now, acknowledgedTimers()) : []), [ready, now])

  // a timer reached 0:00 while the screen was up: heavy haptic once, write it down, let the cards catch up
  useEffect(() => {
    const doneNow = live.filter((t) => t.status === 'done' && !firedRef.current.has(t.id))
    if (!doneNow.length) return
    doneNow.forEach((t) => firedRef.current.add(t.id))
    heavy()
    void repos.cook.expireDue(Date.now()).then(() => syncTimerAlerts(repos)).then(reload)
  }, [live, repos, reload])

  const after = useCallback(async () => {
    await syncTimerAlerts(repos)
    await reload()
    notifyTimersChanged()
  }, [repos, reload])

  // ── derived ────────────────────────────────────────────────────────────
  const factor = ready ? ready.session.servings / (ready.recipe.servings > 0 ? ready.recipe.servings : 1) : 1

  const ingredients = useMemo<PrepIngredient[]>(() => {
    if (!ready) return []
    const { recipe, session, last } = ready
    const scaled = scaleIngredients(recipe.ingredients, recipe.servings, session.servings)
    return scaled.map((i) => {
      const a = displayAmount({ quantity: i.scaled.quantity, quantityMax: i.scaled.quantityMax, unit: i.scaled.unit, itemKey: i.itemKey }, mode)
      const swap = netSubstitutions(session.substitutions).find((s) => s.original.trim().toLowerCase() === i.item.trim().toLowerCase() || s.original.trim().toLowerCase() === i.itemKey)
      return {
        id: i.id, name: swap ? swap.replacement : i.item, swappedFrom: swap ? swap.original : null, amount: a.text, unit: a.unit, approx: a.approx, from: a.from,
        lastNote: ingredientNote(last?.note, i), optional: i.optional, original: i.item,
      }
    })
  }, [ready, mode])

  const stepIngredients = useMemo(
    () => (ready ? ready.recipe.ingredients.map((i) => ({ item: i.item, itemKey: i.itemKey, quantity: i.quantity, quantityMax: i.quantityMax, unit: i.unit })) : []),
    [ready],
  )

  /** A step's text as segments, scaled to the cooking servings and shown in the units mode. */
  const segmentsFor = useCallback((instruction: string): StepSegment[] => stepSegments(instruction, stepIngredients, factor, mode), [stepIngredients, factor, mode])

  /** "1 onion · 3 garlic cloves": what the step names without giving an amount, scaled, at most 6. */
  const usesFor = useCallback(
    (instruction: string): string[] => {
      if (!ready) return []
      const written = new Set(amountsWritten(instruction, stepIngredients).map((i) => i.itemKey))
      const scaled = new Map(scaleIngredients(ready.recipe.ingredients, ready.recipe.servings, ready.session.servings).map((i) => [i.id, i]))
      return ingredientsForStep(instruction, ready.recipe.ingredients, 12)
        .filter((i) => !written.has(i.itemKey))
        .slice(0, 6)
        .map((i) => {
          const s = scaled.get(i.id)!
          const a = displayAmount({ quantity: s.scaled.quantity, quantityMax: s.scaled.quantityMax, unit: s.scaled.unit, itemKey: i.itemKey }, mode)
          return [a.text, a.unit, i.item].filter(Boolean).join(' ')
        })
    },
    [ready, stepIngredients, mode],
  )

  const rowsFor = useCallback((stepPosition: number): TimerRow[] => {
    const step = ready?.recipe.steps.find((s) => s.position === stepPosition)
    return ready && step ? timerRows(step, ready.timers) : []
  }, [ready])

  // ── actions ────────────────────────────────────────────────────────────
  const setMode = useCallback(
    (m: UnitsMode) => {
      setModeState(m)
      unitsChoice.set(recipeId, m)
    },
    [recipeId],
  )

  const act = useCallback(
    async (fn: (session: CookSession, recipe: Recipe) => Promise<unknown>) => {
      if (!ready) return
      await fn(ready.session, ready.recipe)
      await after()
    },
    [ready, after],
  )

  const startTimer = useCallback(
    async (input: { stepPosition: number | null; label: string; seconds: number }): Promise<CookTimer | null> => {
      if (!ready) return null
      const t = await repos.cook.startTimer({ sessionId: ready.session.id, stepPosition: input.stepPosition, label: input.label, durationSec: input.seconds })
      await reload()
      // first start only asks; the ring is in the service, the permission is for the lock-screen card
      const granted = await TimerAlerts.ensurePermission()
      if (!granted) setNotifDenied(true)
      await syncTimerAlerts(repos)
      return t
    },
    [ready, repos, reload],
  )

  const extend = useCallback(
    async (id: string, addSec: number) => {
      const t = ready?.timers.find((x) => x.id === id)
      if (!t) return
      if (addSec < 0 && remainingSec(t, Date.now()) <= 60) return
      await repos.cook.extendTimer(id, addSec)
      firedRef.current.delete(id)
      await after()
    },
    [ready, repos, after],
  )

  const finishEarly = useCallback(
    async (id: string) => {
      await repos.cook.finishTimerEarly(id)
      acknowledgeTimers([id])
      await after()
    },
    [repos, after],
  )

  const dismiss = useCallback(
    async (id: string) => {
      acknowledgeTimers([id])
      await after()
    },
    [after],
  )

  const cancelTimer = useCallback(
    async (id: string) => {
      await repos.cook.cancelTimer(id)
      await after()
    },
    [repos, after],
  )

  return {
    load, ready, mode, setMode, live, now, notifDenied, factor, ingredients, segmentsFor, usesFor, rowsFor, reload, after, act, startTimer, extend, finishEarly, dismiss, cancelTimer, repos,
  }
}

export type Cook = ReturnType<typeof useCook>
