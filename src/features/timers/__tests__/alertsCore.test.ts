// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { setup } from '../../../data/__tests__/helpers'
import type { CookTimer } from '../../../data/types'
import { applyAction, buildCards, cardLines, orderActions } from '../alertsCore'
import { applyTimerActions } from '../applyActions'
import { cardsFor } from '../cards'
import { acknowledgeTimers, acknowledgedTimers, resetTimersState } from '../timersState'
import type { TimerAction } from '../timerTypes'

const T0 = 1_700_000_000_000
const steps = [
  { position: 0, instruction: 'Cut the chicken into bite-size pieces.' },
  { position: 1, instruction: 'Add the coconut milk. Cover and simmer for 15 minutes.' },
  { position: 2, instruction: 'Stir in the spinach.' },
]
const timer = (o: Partial<CookTimer> = {}): CookTimer => ({ id: 't1', sessionId: 's', stepPosition: 1, label: 'simmer', durationSec: 900, status: 'running', startedAt: T0, endsAt: T0 + 900_000, remainingSec: null, ...o })
const input = (timers: CookTimer[], now: number, ack?: Set<string>) => ({ recipeId: 'r1', recipeTitle: 'Chicken coconut curry', steps, timers, now, acknowledged: ack })

describe('cardLines', () => {
  it('says the step and what comes after, in lower case, with the then text in sentence case', () => {
    expect(cardLines(1, steps)).toEqual({ line: 'Step 2 of 3 · then stir in the spinach', then: 'Stir in the spinach' })
  })
  it('says then finish on the last step', () => {
    expect(cardLines(2, steps)).toEqual({ line: 'Step 3 of 3 · then finish', then: 'Finish' })
  })
  it('is just "Timer" for a timer without a step', () => {
    expect(cardLines(null, steps)).toEqual({ line: 'Timer', then: '' })
  })
})

describe('buildCards', () => {
  it('makes a card for a running timer with its end time, label and recipe', () => {
    const cards = buildCards(input([timer()], T0 + 60_000))
    expect(cards).toEqual([
      { timerId: 't1', recipeId: 'r1', recipeTitle: 'Chicken coconut curry', label: 'Simmer', line: 'Step 2 of 3 · then stir in the spinach', then: 'Stir in the spinach', status: 'running', endsAtMs: T0 + 900_000, remainingSec: 840, durationSec: 900 },
    ])
  })
  it('a paused timer has no end time and keeps its remaining seconds', () => {
    const [c] = buildCards(input([timer({ status: 'paused', endsAt: null, remainingSec: 300 })], T0 + 60_000))
    expect(c).toMatchObject({ status: 'paused', endsAtMs: null, remainingSec: 300 })
  })
  it('a running timer whose end passed is a done card (it is what rings) until it is seen', () => {
    const late = T0 + 900_000 + 5000
    const [c] = buildCards(input([timer()], late))
    expect(c).toMatchObject({ status: 'done', remainingSec: 0, endsAtMs: T0 + 900_000 })
    expect(buildCards(input([timer()], late, new Set(['t1'])))).toEqual([])
    expect(buildCards(input([timer({ status: 'done' })], late, new Set(['t1'])))).toEqual([])
  })
  it('leaves out cancelled timers and orders by start', () => {
    const cards = buildCards(input([timer({ id: 'b', startedAt: T0 + 5 }), timer({ id: 'c', status: 'cancelled' }), timer({ id: 'a', startedAt: T0 })], T0 + 1000))
    expect(cards.map((c) => c.timerId)).toEqual(['a', 'b'])
  })
  it('two timers, two cards', () => {
    const cards = buildCards(input([timer({ id: 'a' }), timer({ id: 'b', label: 'rest', stepPosition: 2 })], T0 + 1000))
    expect(cards.map((c) => [c.timerId, c.label, c.line])).toEqual([['a', 'Simmer', 'Step 2 of 3 · then stir in the spinach'], ['b', 'Rest', 'Step 3 of 3 · then finish']])
  })
  it('no timers, no cards', () => {
    expect(buildCards(input([], T0))).toEqual([])
  })
})

describe('applyAction', () => {
  const act = (kind: TimerAction['kind'], at = T0 + 60_000): TimerAction => ({ timerId: 't1', kind, at })
  it('+1 min extends by 60 seconds, from the tap', () => {
    expect(applyAction(timer(), act('plus1'))).toEqual({ call: 'extend', timerId: 't1', addSec: 60, at: T0 + 60_000 })
  })
  it('−1 min takes 60 seconds off, but not when a minute or less is left', () => {
    expect(applyAction(timer(), act('minus1'))).toEqual({ call: 'extend', timerId: 't1', addSec: -60, at: T0 + 60_000 })
    expect(applyAction(timer(), act('minus1', T0 + 840_001)).call).toBe('ignore') // 59.999 s left
    expect(applyAction(timer(), act('minus1', T0 + 840_000)).call).toBe('ignore') // exactly 60 s
    expect(applyAction(timer(), act('minus1', T0 + 839_000)).call).toBe('extend') // 61 s
    expect(applyAction(timer({ status: 'paused', endsAt: null, remainingSec: 45 }), act('minus1')).call).toBe('ignore')
  })
  it('done finishes a running timer early, and only dismisses one that already rang', () => {
    expect(applyAction(timer(), act('done'))).toEqual({ call: 'finishEarly', timerId: 't1', at: T0 + 60_000 })
    expect(applyAction(timer(), act('done', T0 + 901_000))).toEqual({ call: 'acknowledge', timerId: 't1' })
    expect(applyAction(timer({ status: 'done' }), act('done'))).toEqual({ call: 'acknowledge', timerId: 't1' })
  })
  it('+1 min on a timer that rang restarts it, −1 min on it does nothing', () => {
    expect(applyAction(timer({ status: 'done' }), act('plus1')).call).toBe('extend')
    expect(applyAction(timer({ status: 'done' }), act('minus1')).call).toBe('ignore')
  })
  it('ignores a missing or cancelled timer', () => {
    expect(applyAction(null, act('plus1')).call).toBe('ignore')
    expect(applyAction(timer({ status: 'cancelled' }), act('plus1')).call).toBe('ignore')
  })
  it('puts actions in the order they were tapped', () => {
    const list = [act('done', 30), act('plus1', 10), act('plus1', 20)]
    expect(orderActions(list).map((a) => a.at)).toEqual([10, 20, 30])
    expect(list.map((a) => a.at)).toEqual([30, 10, 20]) // the input is not touched
  })
})

describe('on the database', () => {
  async function cooking() {
    resetTimersState()
    const s = await setup(T0)
    const recipe = await s.repos.recipes.create({
      title: 'Chicken coconut curry', servings: 4, ingredients: [{ line: '600 g chicken' }],
      steps: [{ text: 'Cut the chicken.' }, { text: 'Cover and simmer for 15 minutes.' }, { text: 'Stir in the spinach.' }],
    })
    const session = await s.repos.cook.start({ recipeId: recipe.id })
    await s.repos.cook.beginCooking(session.id)
    return { ...s, recipe, session }
  }

  it('reads the cards for the open session, and none without one', async () => {
    const { repos, session } = await cooking()
    expect(await cardsFor(repos, T0)).toEqual([])
    const t = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 900, at: T0 })
    const cards = await cardsFor(repos, T0 + 1000)
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ timerId: t.id, label: 'Simmer', line: 'Step 2 of 3 · then stir in the spinach', status: 'running', endsAtMs: T0 + 900_000 })
    await repos.cook.abandon(session.id)
    expect(await cardsFor(repos, T0 + 1000)).toEqual([])
  })

  it('applies +1, +1, −1 and then done in the order tapped', async () => {
    const { repos, session } = await cooking()
    const t = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 900, at: T0 })
    await applyTimerActions(repos, [
      { timerId: t.id, kind: 'minus1', at: T0 + 30_000 },
      { timerId: t.id, kind: 'plus1', at: T0 + 10_000 },
      { timerId: t.id, kind: 'plus1', at: T0 + 20_000 },
    ])
    const after = (await repos.cook.getTimer(t.id))!
    expect(after.durationSec).toBe(900 + 60)
    expect(after.endsAt).toBe(T0 + 960_000)
    await applyTimerActions(repos, [{ timerId: t.id, kind: 'done', at: T0 + 100_000 }])
    const done = (await repos.cook.getTimer(t.id))!
    expect(done.status).toBe('done')
    expect(done.durationSec).toBe(100)
    expect(acknowledgedTimers().has(t.id)).toBe(true)
    expect(await cardsFor(repos, T0 + 101_000)).toEqual([])
  })

  it('applies a drained queue once: a second drain is empty, so nothing is added twice', async () => {
    const { repos, session } = await cooking()
    const t = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 900, at: T0 })
    const queue: TimerAction[] = [{ timerId: t.id, kind: 'plus1', at: T0 + 1000 }]
    const drain = () => queue.splice(0)
    await applyTimerActions(repos, drain())
    await applyTimerActions(repos, drain())
    expect((await repos.cook.getTimer(t.id))!.durationSec).toBe(960)
  })

  it('+1 min after the timer ran out restarts it from the tap (the app was closed when it rang)', async () => {
    const { repos, session } = await cooking()
    const t = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 60, at: T0 })
    const tap = T0 + 90_000
    await applyTimerActions(repos, [{ timerId: t.id, kind: 'plus1', at: tap }])
    const after = (await repos.cook.getTimer(t.id))!
    expect(after.status).toBe('running')
    expect(after.endsAt).toBe(tap + 60_000)
  })

  it('−1 min under a minute left does nothing', async () => {
    const { repos, session } = await cooking()
    const t = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 90, at: T0 })
    await applyTimerActions(repos, [{ timerId: t.id, kind: 'minus1', at: T0 + 40_000 }]) // 50 s left
    expect((await repos.cook.getTimer(t.id))!.endsAt).toBe(T0 + 90_000)
  })

  it('a timer that rang is a done card until Recpy is opened, then it is gone', async () => {
    const { repos, session } = await cooking()
    const t = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 60, at: T0 })
    const late = T0 + 120_000
    expect((await cardsFor(repos, late))[0]).toMatchObject({ status: 'done' })
    await repos.cook.expireDue(late)
    expect((await cardsFor(repos, late))[0]).toMatchObject({ status: 'done' })
    acknowledgeTimers([t.id])
    expect(await cardsFor(repos, late)).toEqual([])
  })

  it('two timers, then abandon: no cards left', async () => {
    const { repos, session } = await cooking()
    await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 900, at: T0 })
    await repos.cook.startTimer({ sessionId: session.id, stepPosition: 2, label: 'rest', durationSec: 300, at: T0 })
    expect(await cardsFor(repos, T0 + 1000)).toHaveLength(2)
    await repos.cook.abandon(session.id)
    expect(await cardsFor(repos, T0 + 1000)).toEqual([])
  })

  it('finishing the session clears the cards', async () => {
    const { repos, session } = await cooking()
    await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 900, at: T0 })
    await repos.cook.finish(session.id, {})
    expect(await cardsFor(repos, T0 + 1000)).toEqual([])
  })

  it('a restart with running, paused and expired timers shows each as it is', async () => {
    const { repos, session } = await cooking()
    const run = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 1, label: 'simmer', durationSec: 3600, at: T0 })
    const pause = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 2, label: 'rest', durationSec: 600, at: T0 })
    await repos.cook.pauseTimer(pause.id, T0 + 100_000)
    const gone = await repos.cook.startTimer({ sessionId: session.id, stepPosition: 0, label: 'marinate', durationSec: 60, at: T0 })
    const now = T0 + 300_000
    await repos.cook.expireDue(now)
    const cards = await cardsFor(repos, now)
    const byId = Object.fromEntries(cards.map((c) => [c.timerId, c]))
    expect(byId[run.id]).toMatchObject({ status: 'running', remainingSec: 3300 })
    expect(byId[pause.id]).toMatchObject({ status: 'paused', remainingSec: 500, endsAtMs: null })
    expect(byId[gone.id]).toMatchObject({ status: 'done' })
  })
})
