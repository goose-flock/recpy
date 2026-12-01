// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { CookSession, CookTimer, RecipeStep } from '../../../data/types'
import {
  capLabel, continueSlab, eggStates, headlineTimer, liveTimers, netSubstitutions, pickTakeover, prepSlab, stepLabel, stepSlab, stepTextSize, takeoverSlab, timerRows, titleSize,
} from '../cookModel'

const step = (position: number, instruction: string, timers: RecipeStep['timers'] = []): RecipeStep => ({ id: `s${position}`, position, section: null, instruction, timers })
const STEPS: RecipeStep[] = [
  step(0, 'Cut the chicken into bite-size pieces.'),
  step(1, 'Fry the onion in the oil.'),
  step(2, 'Add the paste, then the chicken.'),
  step(3, 'Add the coconut milk. Cover and simmer for 15 minutes.', [{ label: 'simmer', seconds: 900, secondsMax: null }]),
  step(4, 'Stir in the spinach.'),
]
const timer = (o: Partial<CookTimer>): CookTimer => ({ id: 't1', sessionId: 's', stepPosition: 3, label: 'simmer', durationSec: 900, status: 'running', startedAt: 1000, endsAt: 1000 + 900_000, remainingSec: null, ...o })

describe('labels and sizes', () => {
  it('says where you are, with the section when there is one', () => {
    expect(stepLabel(3, 7, null)).toBe('Step 4 of 7')
    expect(stepLabel(3, 7, 'Curry')).toBe('Step 4 of 7 · Curry')
  })
  it('steps at 44 when characters x font scale <= 80, else 28', () => {
    const t = 'a'.repeat(60)
    expect(stepTextSize(t, 1)).toBe(44)
    expect(stepTextSize(t, 1.3)).toBe(44) // 78
    expect(stepTextSize('a'.repeat(62), 1.3)).toBe(28) // 80.6
    expect(stepTextSize('a'.repeat(81), 1)).toBe(28)
    expect(stepTextSize('a'.repeat(80), 1)).toBe(44)
  })
  it('titles are 44 until they would not fit two lines', () => {
    expect(titleSize('Chicken coconut curry')).toBe(44)
    expect(titleSize('Slow-roasted shoulder of lamb with white beans and rosemary')).toBe(28)
  })
  it('capitalises a label and falls back to Timer', () => {
    expect(capLabel('simmer')).toBe('Simmer')
    expect(capLabel('  ')).toBe('Timer')
  })
})

describe('eggStates', () => {
  const session = (o: Partial<CookSession>): Pick<CookSession, 'phase' | 'currentStep' | 'steps'> => ({
    phase: 'cooking', currentStep: 3, steps: [0, 1, 2, 3, 4, 5, 6].map((position) => ({ position, doneAt: position < 3 ? 1 : null, skipped: false })), ...o,
  })
  it('fills the done, rings the current, leaves the rest hollow', () => {
    expect(eggStates(session({}))).toEqual(['done', 'done', 'done', 'now', 'planned', 'planned', 'planned'])
  })
  it('draws a skipped step dashed and keeps the current ringed even when it is done', () => {
    const s = session({ currentStep: 1 })
    s.steps[2] = { position: 2, doneAt: null, skipped: true }
    expect(eggStates(s)).toEqual(['done', 'now', 'missing', 'planned', 'planned', 'planned', 'planned'])
  })
  it('has no ringed egg in Prep', () => {
    expect(eggStates(session({ phase: 'prep', currentStep: 0 }))!.every((e) => e !== 'now')).toBe(true)
  })
  it('draws none above 12 steps or for no steps', () => {
    expect(eggStates(session({ steps: Array.from({ length: 13 }, (_, position) => ({ position, doneAt: null, skipped: false })) }))).toBeNull()
    expect(eggStates(session({ steps: [] }))).toBeNull()
    expect(eggStates(session({ steps: Array.from({ length: 12 }, (_, position) => ({ position, doneAt: null, skipped: false })) }))).toHaveLength(12)
  })
})

describe('timers', () => {
  it('shows running, paused and unseen done timers; drops cancelled ones and dismissed done ones', () => {
    const now = 1000 + 900_000 + 5000
    const list = [
      timer({ id: 'run', endsAt: now + 60_000 }),
      timer({ id: 'pau', status: 'paused', endsAt: null, remainingSec: 120 }),
      timer({ id: 'dun', endsAt: now - 1000 }), // ran out, nobody wrote it down
      timer({ id: 'seen', status: 'done', endsAt: now - 5000 }),
      timer({ id: 'gone', status: 'cancelled' }),
    ]
    const live = liveTimers(list, now, new Set(['seen']))
    expect(live.map((t) => [t.id, t.status, t.remaining])).toEqual([['run', 'running', 60], ['pau', 'paused', 120], ['dun', 'done', 0]])
    expect(live[0].label).toBe('Simmer')
  })
  it('puts the running timer that ends first in the headline, else paused, else done', () => {
    const now = 10_000
    const live = liveTimers([timer({ id: 'a', endsAt: now + 500_000 }), timer({ id: 'b', endsAt: now + 60_000 })], now)
    expect(headlineTimer(live)?.id).toBe('b')
    expect(headlineTimer(liveTimers([timer({ id: 'p', status: 'paused', endsAt: null, remainingSec: 5 }), timer({ id: 'd', status: 'done', endsAt: 1 })], now))?.id).toBe('p')
    expect(headlineTimer([])).toBeNull()
  })
  it('lists the detected timers of a step that nobody started', () => {
    const rows = timerRows(STEPS[3], [])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ label: 'Simmer', seconds: 900, stepPosition: 3 })
    expect(timerRows(STEPS[3], [timer({})])).toEqual([])
    // a cancelled timer (Undo) makes the row come back
    expect(timerRows(STEPS[3], [timer({ status: 'cancelled' })])).toHaveLength(1)
    // a timer of another step does not count
    expect(timerRows(STEPS[3], [timer({ stepPosition: 2 })])).toHaveLength(1)
  })
  it('makes two rows for two timers with one label, and starting one leaves the other', () => {
    const s = step(0, 'Simmer 10 minutes, then simmer 5 more.', [{ label: 'simmer', seconds: 600, secondsMax: null }, { label: 'simmer', seconds: 300, secondsMax: null }])
    expect(timerRows(s, [])).toHaveLength(2)
    expect(timerRows(s, [timer({ stepPosition: 0 })])).toHaveLength(1)
    expect(timerRows(s, [timer({ stepPosition: 0 }), timer({ id: 't2', stepPosition: 0 })])).toHaveLength(0)
  })
})

describe('takeover rule', () => {
  const now = 20_000
  const running = (id: string, stepPosition: number | null) => liveTimers([timer({ id, stepPosition, endsAt: now + 600_000 })], now)[0]
  it('takes over when exactly one timer is live and it belongs to this step', () => {
    expect(pickTakeover([running('a', 3)], 3)?.id).toBe('a')
  })
  it('does not for a timer of another step, or for two timers', () => {
    expect(pickTakeover([running('a', 2)], 3)).toBeNull()
    expect(pickTakeover([running('a', 3), running('b', 3)], 3)).toBeNull()
  })
  it('opens the timer the user chose, even among several', () => {
    expect(pickTakeover([running('a', 3), running('b', 2)], 4, { explicit: 'b' })?.id).toBe('b')
  })
  it('stays on the step view after the user tapped the step line', () => {
    expect(pickTakeover([running('a', 3)], 3, { muted: new Set(['a']) })).toBeNull()
    expect(pickTakeover([running('a', 3)], 3, { explicit: 'a', muted: new Set(['a']) })?.id).toBe('a')
  })
  it('ignores an explicit id that is gone', () => {
    expect(pickTakeover([], 3, { explicit: 'x' })).toBeNull()
  })
})

describe('the slab', () => {
  it('Prep starts step 1 and names it; no steps goes to Done cooking', () => {
    expect(prepSlab({ title: 'Curry', steps: STEPS })).toMatchObject({ kind: 'start', label: 'Start', value: 'Step 1 · Cut the chicken' })
    expect(prepSlab({ title: 'Curry', steps: [] })).toMatchObject({ kind: 'done-cooking', value: 'Curry' })
  })
  it('a step with an unstarted timer starts it and says what comes after', () => {
    const rows = timerRows(STEPS[3], [])
    expect(stepSlab({ title: 'Curry', steps: STEPS, currentStep: 3, rows })).toMatchObject({ kind: 'timer', label: 'Start simmer', value: '15:00 · then stir in the spinach' })
  })
  it('the timer slab on the last step says then finish', () => {
    const steps = [step(0, 'Simmer 15 minutes.', [{ label: 'simmer', seconds: 900, secondsMax: null }])]
    expect(stepSlab({ title: 'Curry', steps, currentStep: 0, rows: timerRows(steps[0], []) }).value).toBe('15:00 · then finish')
  })
  it('otherwise it names the next step, and on the last step it finishes', () => {
    expect(stepSlab({ title: 'Curry', steps: STEPS, currentStep: 1, rows: [] })).toMatchObject({ kind: 'next', label: 'Next · step 3 of 5', value: 'Add the paste' })
    expect(stepSlab({ title: 'Curry', steps: STEPS, currentStep: 4, rows: [] })).toMatchObject({ kind: 'finish', label: 'Finish', value: 'Curry' })
  })
  it('under the takeover it skips ahead while the timer runs and goes back to Next once it is done', () => {
    const now = 20_000
    const run = liveTimers([timer({ endsAt: now + 600_000 })], now)[0]
    const done = liveTimers([timer({ endsAt: now - 1 })], now)[0]
    expect(takeoverSlab({ title: 'Curry', steps: STEPS, currentStep: 3, timer: run })).toMatchObject({ kind: 'skip-ahead', label: 'Skip ahead · timer keeps running', value: 'Stir in the spinach' })
    expect(takeoverSlab({ title: 'Curry', steps: STEPS, currentStep: 3, timer: done })).toMatchObject({ kind: 'next', label: 'Next · step 5 of 5' })
    expect(takeoverSlab({ title: 'Curry', steps: STEPS, currentStep: 4, timer: run })).toMatchObject({ kind: 'finish' })
  })
  it("Tonight's slab continues at the step", () => {
    const s = { phase: 'cooking' as const, currentStep: 3, steps: STEPS.map((x) => ({ position: x.position, doneAt: null, skipped: false })) }
    expect(continueSlab(s, 'Chicken coconut curry')).toMatchObject({ label: 'Continue · step 4 of 5', value: 'Chicken coconut curry' })
    expect(continueSlab({ ...s, phase: 'prep' }, 'x').label).toBe('Continue · prep')
  })
})

describe('netSubstitutions', () => {
  it('keeps a swap, drops one that was undone, and follows a chain', () => {
    expect(netSubstitutions([{ original: 'lime', replacement: 'lemon' }])).toEqual([{ original: 'lime', replacement: 'lemon' }])
    expect(netSubstitutions([{ original: 'lime', replacement: 'lemon' }, { original: 'lemon', replacement: 'lime' }])).toEqual([])
    expect(netSubstitutions([{ original: 'lime', replacement: 'lemon' }, { original: 'lemon', replacement: 'orange' }])).toEqual([{ original: 'lime', replacement: 'orange' }])
    expect(netSubstitutions([{ original: 'Lime', replacement: ' ' }])).toEqual([])
  })
})
