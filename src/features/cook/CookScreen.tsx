// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Cook: Prep, one step per screen, and the timer takeover, always on black. This file only decides
 * which one is showing and what the slab and the Android back button do; the state and the writes live in `useCook`, the
 * decisions in `cookModel`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BackHandler, View } from 'react-native'
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router'
import { Body, Pill, Screen, Slab } from '@goose/ui-native'
import { formatClock } from '@/cook/timers'
import { routes, type CookParams } from '@/features/shared/nav'
import { useSettings } from '@/features/shared/useSettings'
import { useCookKeepAwake } from '@/features/shared/keepAwake'
import { syncTimerAlerts } from '@/features/timers/service'
import { ConfirmSheet } from './ui'
import { MenuSheet } from './MenuSheet'
import { Prep } from './Prep'
import { StepView, plainText } from './StepView'
import { SwapSheet } from './SwapSheet'
import { TimerTakeover } from './TimerTakeover'
import { eggStates, pickTakeover, prepSlab, stepSlab, takeoverSlab, type SlabModel, type TimerRow } from './cookModel'
import { shortStep } from './shortStep'
import { stepTimerNote } from './lastTime'
import { useCook } from './useCook'

type View_ = 'prep' | 'step'
interface UndoState {
  label: string
  token: string
  onUndo: () => void
}

export function CookScreen({ params }: { params: CookParams }) {
  const router = useRouter()
  const cook = useCook({ recipeId: params.recipeId, entry: params.entry, servings: params.servings, units: params.units })
  const { settings } = useSettings()
  const focused = useIsFocused()
  useCookKeepAwake(settings.keepAwake && focused)

  const [viewChoice, setView] = useState<View_ | null>(null)
  const [explicit, setExplicit] = useState<string | null>(null)
  const [muted, setMuted] = useState<ReadonlySet<string>>(new Set())
  const [menu, setMenu] = useState(false)
  const [swap, setSwap] = useState<string | null>(null)
  const [stopAsk, setStopAsk] = useState(false)
  const [timerAsk, setTimerAsk] = useState(false)
  const [undo, setUndo] = useState<UndoState | null>(null)

  const ready = cook.ready
  const session = ready?.session
  const recipe = ready?.recipe

  // until the user moves between them: Prep for a new session, the step for one under way
  const view: View_ | null = viewChoice ?? (session ? (session.phase === 'prep' ? 'prep' : 'step') : null)

  // it ended elsewhere (stopped from Tonight): nothing to show here
  useEffect(() => {
    if (cook.load.status === 'ended') router.dismissTo(routes.tonight())
  }, [cook.load.status, router])

  const step = recipe && session ? recipe.steps[Math.min(session.currentStep, recipe.steps.length - 1)] : undefined
  const total = recipe?.steps.length ?? 0
  const takeover = view === 'step' && step ? pickTakeover(cook.live, step.position, { explicit, muted }) : null

  const leaveTakeover = useCallback(() => {
    if (takeover) setMuted((m) => new Set(m).add(takeover.id))
    setExplicit(null)
  }, [takeover])

  const goBackFromPrep = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace(routes.recipe(params.recipeId))
  }, [router, params.recipeId])

  // Android back: on a step go to the one before, on step 1 to Prep, on Prep leave Cook (the session stays open)
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (view !== 'step' || !session) return false
        if (takeover) {
          leaveTakeover()
          return true
        }
        if (session.currentStep > 0) void cook.act((s) => cook.repos.cook.previousStep(s.id))
        else setView('prep')
        return true
      })
      return () => sub.remove()
    }, [view, session, takeover, leaveTakeover, cook]),
  )

  // ── actions ────────────────────────────────────────────────────────────
  const finishCooking = useCallback(async () => {
    if (!session) return
    setTimerAsk(false)
    if (total > 0) await cook.repos.cook.nextStep(session.id) // marks the last step done
    router.replace(routes.finish(session.id))
  }, [session, total, cook.repos, router])

  const startRow = useCallback(
    async (row: TimerRow) => {
      const t = await cook.startTimer({ stepPosition: row.stepPosition, label: row.rawLabel, seconds: row.seconds })
      if (!t) return
      setExplicit(t.id)
      setUndo({
        label: `${row.label} started · ${formatClock(row.seconds)}`,
        token: t.id,
        onUndo: () => {
          setUndo(null)
          setExplicit(null)
          void cook.cancelTimer(t.id)
        },
      })
    },
    [cook],
  )

  const addTimer = useCallback(
    async (seconds: number) => {
      setMenu(false)
      const t = await cook.startTimer({ stepPosition: null, label: 'Timer', seconds })
      if (!t) return
      setExplicit(t.id)
      setUndo({
        label: `Timer started · ${formatClock(seconds)}`,
        token: t.id,
        onUndo: () => {
          setUndo(null)
          setExplicit(null)
          void cook.cancelTimer(t.id)
        },
      })
    },
    [cook],
  )

  const stopCooking = useCallback(async () => {
    if (!session) return
    setStopAsk(false)
    await cook.repos.cook.abandon(session.id)
    await syncTimerAlerts(cook.repos)
    router.dismissTo(routes.tonight())
  }, [session, cook.repos, router])

  const swapIngredient = useCallback(
    (original: string, replacement: string) => {
      setSwap(null)
      void cook.act((s) => cook.repos.cook.addSubstitution(s.id, original, replacement))
      setUndo({
        label: `${original} → ${replacement}`,
        token: `swap:${original}:${replacement}:${Date.now()}`,
        onUndo: () => {
          setUndo(null)
          // the Undo is the swap the other way round; the net list then has no trace of it
          void cook.act((s) => cook.repos.cook.addSubstitution(s.id, replacement, original))
        },
      })
    },
    [cook],
  )

  // ── what the slab says ─────────────────────────────────────────────────
  const slab: SlabModel | null = useMemo(() => {
    if (!recipe || !session) return null
    if (view === 'prep') return prepSlab({ title: recipe.title, steps: recipe.steps })
    if (!step) return null
    if (takeover) return takeoverSlab({ title: recipe.title, steps: recipe.steps, currentStep: session.currentStep, timer: takeover })
    return stepSlab({ title: recipe.title, steps: recipe.steps, currentStep: session.currentStep, rows: cook.rowsFor(step.position) })
  }, [recipe, session, view, step, takeover, cook])

  const onSlab = useCallback(async () => {
    if (!slab || !session) return
    switch (slab.kind) {
      case 'start':
        if (session.phase === 'prep') await cook.act((s) => cook.repos.cook.beginCooking(s.id))
        setView('step')
        break
      case 'done-cooking':
      case 'finish':
        // a timer still counting down would be stopped silently: ask first
        if (cook.live.some((t) => t.status === 'running' || t.status === 'paused')) setTimerAsk(true)
        else await finishCooking()
        break
      case 'timer':
        if (slab.row) await startRow(slab.row)
        break
      case 'next':
      case 'skip-ahead':
        setExplicit(null)
        await cook.act((s) => cook.repos.cook.nextStep(s.id))
        break
    }
  }, [slab, session, cook, startRow, finishCooking])

  // ── drawing ────────────────────────────────────────────────────────────
  if (cook.load.status === 'missing') {
    return (
      <Screen mode="black">
        <View style={{ marginTop: 48 }}>
          <Body size="title">This recipe isn&apos;t here any more.</Body>
          <View style={{ marginTop: 24, flexDirection: 'row' }}>
            <Pill label="Tonight" height={56} onPress={() => router.dismissTo(routes.tonight())} />
          </View>
        </View>
      </Screen>
    )
  }
  if (!ready || !session || !recipe || !slab || view === null) return <Screen mode="black" />

  const footer = <Slab inset label={slab.label} figure={{ value: slab.value }} steps={[44, 28]} onPress={() => void onSlab()} undo={undo ? { label: undo.label, token: undo.token, onUndo: undo.onUndo, onExpire: () => setUndo((u) => (u?.token === undo.token ? null : u)) } : undefined} />

  const menuSteps = recipe.steps.map((s, i) => ({ index: i, text: shortStep(s.instruction) || `Step ${i + 1}`, current: i === session.currentStep && view === 'step', done: session.steps[i]?.doneAt != null }))
  const menuEl = (
    <MenuSheet
      visible={menu}
      ingredients={cook.ingredients}
      steps={menuSteps}
      canSkip={view === 'step' && session.currentStep < total - 1}
      onClose={() => setMenu(false)}
      onGoTo={(i) => {
        setMenu(false)
        setView('step')
        setExplicit(null)
        void cook.act((s) => cook.repos.cook.goToStep(s.id, i))
      }}
      onSkip={() => {
        setMenu(false)
        setExplicit(null)
        void cook.act((s) => cook.repos.cook.skipStep(s.id))
      }}
      onAddTimer={(sec) => void addTimer(sec)}
      onLeave={() => {
        setMenu(false)
        router.dismissTo(routes.tonight())
      }}
      onStop={() => {
        setMenu(false)
        setStopAsk(true)
      }}
    />
  )
  const modals = (
    <>
      {menuEl}
      <SwapSheet ingredient={swap} onClose={() => setSwap(null)} onSwap={swapIngredient} />
      <ConfirmSheet
        visible={timerAsk}
        title="A timer is still running."
        body="Finishing stops it."
        cancelLabel="Keep cooking"
        confirmLabel="Stop timer and finish"
        onCancel={() => setTimerAsk(false)}
        onConfirm={() => void finishCooking()}
      />
      <ConfirmSheet
        visible={stopAsk}
        title={`Stop cooking ${recipe.title}?`}
        body="Its timers stop."
        cancelLabel="Keep cooking"
        confirmLabel="Stop"
        onCancel={() => setStopAsk(false)}
        onConfirm={() => void stopCooking()}
      />
    </>
  )

  if (view === 'prep') {
    return (
      <Screen mode="black" footer={footer} style={{ paddingHorizontal: 0 }}>
        <Prep
          recipe={recipe}
          servings={session.servings}
          mode={cook.mode}
          last={ready.last}
          ingredients={cook.ingredients}
          substitutions={session.substitutions}
          onBack={goBackFromPrep}
          onServings={(n) => void cook.act((s) => cook.repos.cook.setServings(s.id, n))}
          onMode={cook.setMode}
          onApplySubstitution={(o, r) => void cook.act((s) => cook.repos.cook.addSubstitution(s.id, o, r))}
          onSwap={(ing) => setSwap(ing.name)}
        />
        {modals}
      </Screen>
    )
  }

  if (!step) {
    // a recipe with no steps has no step view: Prep's slab already said "Done cooking"
    return <Screen mode="black">{modals}</Screen>
  }

  const eggs = eggStates(session)
  const stripTimers = cook.live.filter((t) => t.id !== takeover?.id)
  const segments = cook.segmentsFor(step.instruction)

  return (
    <Screen mode="black" footer={footer} style={{ paddingHorizontal: 0 }}>
      {takeover ? (
        <TimerTakeover
          timer={takeover}
          section={step.section}
          stepLine={`Step ${step.position + 1} of ${total}. ${plainText(segments)}`}
          others={stripTimers}
          onOpenTimer={(id) => {
            setExplicit(id)
            setMuted(new Set())
          }}
          deniedLine={cook.notifDenied}
          onMenu={() => setMenu(true)}
          onBackToStep={leaveTakeover}
          onMinus={() => void cook.extend(takeover.id, -60)}
          onPlus={() => void cook.extend(takeover.id, 60)}
          onDoneEarly={() => {
            setExplicit(null)
            void cook.finishEarly(takeover.id)
          }}
          onDismiss={() => {
            setExplicit(null)
            void cook.dismiss(takeover.id)
          }}
        />
      ) : (
        <StepView
          step={step}
          total={total}
          eggs={eggs}
          segments={segments}
          uses={cook.usesFor(step.instruction)}
          rows={cook.rowsFor(step.position)}
          rowNote={(row) => stepTimerNote(ready.last, row.stepPosition, row.rawLabel)}
          strip={stripTimers}
          deniedLine={cook.notifDenied}
          onGoTo={(i) => void cook.act((s) => cook.repos.cook.goToStep(s.id, i))}
          onMenu={() => setMenu(true)}
          onStartRow={(row) => void startRow(row)}
          onOpenTimer={(id) => {
            setExplicit(id)
            setMuted(new Set())
          }}
        />
      )}
      {modals}
    </Screen>
  )
}
