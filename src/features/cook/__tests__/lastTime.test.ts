// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import type { CookSession, CookTimer, RecipeStep } from '../../../data/types'
import { dayMonth, ingredientNote, lastTime, stepTimerNote, timerDiffs } from '../lastTime'

const steps: Array<Pick<RecipeStep, 'position' | 'timers'>> = [
  { position: 0, timers: [] },
  { position: 3, timers: [{ label: 'simmer', seconds: 900, secondsMax: null }] },
  { position: 5, timers: [{ label: 'rest', seconds: 300, secondsMax: null }] },
]
const timer = (o: Partial<CookTimer>): CookTimer => ({ id: 't', sessionId: 's', stepPosition: 3, label: 'simmer', durationSec: 1500, status: 'done', startedAt: 1, endsAt: 2, remainingSec: null, ...o })
const session = (o: Partial<CookSession> = {}): CookSession => ({
  id: 's', recipeId: 'r', entryId: null, startedAt: new Date(2026, 9, 14, 18, 0).getTime(), completedAt: new Date(2026, 9, 14, 18, 41).getTime(), servings: 2, phase: 'finished', currentStep: 6,
  rating: null, wouldCookAgain: null, substitutions: [], skipped: [], notes: null, steps: [], ...o,
})

describe('lastTime', () => {
  it('is null with no history or an unfinished session', () => {
    expect(lastTime(undefined, [], { steps })).toBeNull()
    expect(lastTime(null, [], { steps })).toBeNull()
    expect(lastTime(session({ phase: 'abandoned' }), [], { steps })).toBeNull()
  })
  it('says how much longer a timer ran: simmer extended from 15 to 25 minutes', () => {
    const lt = lastTime(session({ notes: 'Less fish sauce.' }), [timer({})], { steps })!
    expect(lt.diffs).toHaveLength(1)
    expect(lt.diffs[0].sentence).toBe('Simmer took 25 min, not 15.')
    expect(lt.diffs[0].short).toBe('Took 25 min, not 15.')
    expect(lt.body).toBe('Simmer took 25 min, not 15. Less fish sauce.')
    expect(lt.note).toBe('Less fish sauce.')
    expect(lt.dateLabel).toBe('14 Oct')
    expect(lt.servings).toBe(2)
  })
  it('ignores a difference under 60 seconds, and cancelled or other-step timers', () => {
    expect(timerDiffs(steps, [timer({ durationSec: 930 })])).toEqual([])
    expect(timerDiffs(steps, [timer({ durationSec: 959 })])).toEqual([])
    expect(timerDiffs(steps, [timer({ durationSec: 960 })])).toHaveLength(1)
    expect(timerDiffs(steps, [timer({ status: 'cancelled' })])).toEqual([])
    expect(timerDiffs(steps, [timer({ stepPosition: 1 })])).toEqual([])
  })
  it('also says when a timer ran shorter (done early)', () => {
    expect(timerDiffs(steps, [timer({ durationSec: 480 })])[0].sentence).toBe('Simmer took 8 min, not 15.')
  })
  it('writes hours when a time is an hour or more', () => {
    const long = [{ position: 0, timers: [{ label: 'roast', seconds: 3600, secondsMax: null }] }]
    expect(timerDiffs(long, [timer({ stepPosition: 0, label: 'roast', durationSec: 5400 })])[0].sentence).toBe('Roast took 1 h 30 min, not 1 h.')
  })
  it('has no body when nothing differed and no note was left, and still offers the servings and swaps', () => {
    const lt = lastTime(session({ servings: 3, substitutions: [{ original: 'lime', replacement: 'lemon' }] }), [timer({ durationSec: 900 })], { steps })!
    expect(lt.body).toBe('')
    expect(lt.servings).toBe(3)
    expect(lt.substitutions).toEqual([{ original: 'lime', replacement: 'lemon' }])
  })
  it('keeps only the swaps that held (an undone swap is nothing)', () => {
    const lt = lastTime(session({ substitutions: [{ original: 'lime', replacement: 'lemon' }, { original: 'lemon', replacement: 'lime' }, { original: 'cream', replacement: 'milk' }] }), [], { steps })!
    expect(lt.substitutions).toEqual([{ original: 'cream', replacement: 'milk' }])
  })
  it('looks up the line under a step timer', () => {
    const lt = lastTime(session(), [timer({})], { steps })!
    expect(stepTimerNote(lt, 3, 'simmer')).toBe('Took 25 min, not 15.')
    expect(stepTimerNote(lt, 5, 'rest')).toBeNull()
    expect(stepTimerNote(null, 3, 'simmer')).toBeNull()
  })
  it('formats the day as 14 Oct', () => {
    expect(dayMonth(new Date(2026, 9, 4, 12).getTime())).toBe('4 Oct')
  })
})

describe('ingredientNote', () => {
  const fish = { item: 'fish sauce', itemKey: 'fish sauce' }
  it('returns the clause of the note that names the ingredient', () => {
    expect(ingredientNote('Less fish sauce, more lime.', fish)).toBe('less fish sauce')
    expect(ingredientNote('Needed more time. Less fish sauce.', fish)).toBe('less fish sauce')
  })
  it('matches a plural and ignores case', () => {
    expect(ingredientNote('Too many Onions', { item: 'onion', itemKey: 'onion' })).toBe('too many Onions')
  })
  it('is null when the note does not mention it, or there is no note', () => {
    expect(ingredientNote('Less fish sauce.', { item: 'garlic', itemKey: 'garlic' })).toBeNull()
    expect(ingredientNote(null, fish)).toBeNull()
    expect(ingredientNote('', fish)).toBeNull()
  })
  it('keeps the clause to 40 characters, cut at a word', () => {
    const out = ingredientNote('Use half as much of the fish sauce than the recipe says next time around', fish)!
    expect(out.length).toBeLessThanOrEqual(40)
    expect(out.startsWith('use half as much')).toBe(true)
  })
})
