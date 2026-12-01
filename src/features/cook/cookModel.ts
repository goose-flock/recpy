// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The pure model behind Cook and Tonight's "cooking now" state: labels, eggs, the slab per
 * state, the timer rows, the takeover rule and the step text size. No React, no database.
 */
import type { CookSession, CookTimer, RecipeStep, StepTimer } from '../../data/types'
import { effectiveStatus, formatClock, remainingSec } from '../../cook/timers'
import { lowerFirst, shortStep, upperFirst } from './shortStep'

/** More steps than this and the eggs are left out (the label says where you are). */
export const MAX_EGGS = 12

export type EggKind = 'planned' | 'now' | 'done' | 'missing'

/** "Step 4 of 7", with " · Curry" when the step has a section. `position` is zero-based. */
export function stepLabel(position: number, total: number, section: string | null): string {
  const base = `Step ${position + 1} of ${total}`
  return section ? `${base} · ${section}` : base
}

/**
 * One egg per step: done = filled, the current step = ringed, a skipped step = dashed, the rest hollow.
 * `null` when there are too many steps to draw.
 */
export function eggStates(session: Pick<CookSession, 'phase' | 'currentStep' | 'steps'>): EggKind[] | null {
  if (session.steps.length === 0 || session.steps.length > MAX_EGGS) return null
  return session.steps.map((s, i): EggKind => {
    if (session.phase === 'cooking' && i === session.currentStep) return 'now'
    if (s.doneAt !== null) return 'done'
    if (s.skipped) return 'missing'
    return 'planned'
  })
}

/** 44 when the text is short enough to stay at 44 at this font scale, else 28. */
export function stepTextSize(text: string, fontScale: number): 44 | 28 {
  return text.length * (fontScale > 0 ? fontScale : 1) <= 80 ? 44 : 28
}

/** Dish titles are 44 and fall to 28 when they would not fit two lines. */
export function titleSize(title: string, fontScale = 1): 44 | 28 {
  return title.length * (fontScale > 0 ? fontScale : 1) <= 38 ? 44 : 28
}

// ── timers ────────────────────────────────────────────────────────────────

export type LiveStatus = 'running' | 'paused' | 'done'

/** A timer of the open session that the screens show: running, paused, or done and not yet dismissed. */
export interface LiveTimer {
  id: string
  stepPosition: number | null
  /** "Simmer" */
  label: string
  durationSec: number
  status: LiveStatus
  endsAt: number | null
  /** Seconds left at `now`; 0 when done. */
  remaining: number
}

export function capLabel(label: string): string {
  const t = label.trim()
  return t ? upperFirst(t) : 'Timer'
}

/** The timers to show at `now`: cancelled ones and the done ones the user dismissed are gone. */
export function liveTimers(timers: readonly CookTimer[], now: number, dismissed: ReadonlySet<string> = new Set()): LiveTimer[] {
  const out: LiveTimer[] = []
  for (const t of timers) {
    if (t.status === 'cancelled') continue
    const status = effectiveStatus(t, now)
    if (status === 'cancelled') continue
    if (status === 'done' && dismissed.has(t.id)) continue
    out.push({
      id: t.id, stepPosition: t.stepPosition, label: capLabel(t.label), durationSec: t.durationSec, status,
      endsAt: t.endsAt, remaining: status === 'done' ? 0 : remainingSec(t, now),
    })
  }
  return out
}

/** The one timer Tonight puts in 104 violet: the running one that ends first, else a paused one, else a done one. */
export function headlineTimer(live: readonly LiveTimer[]): LiveTimer | null {
  const running = live.filter((t) => t.status === 'running').sort((a, b) => (a.endsAt ?? 0) - (b.endsAt ?? 0))
  return running[0] ?? live.find((t) => t.status === 'paused') ?? live.find((t) => t.status === 'done') ?? null
}

export interface TimerRow {
  /** Stable within the step: `<position>:<index>`. */
  key: string
  stepPosition: number
  /** "Simmer" */
  label: string
  /** The raw label as detected ("simmer"), stored on the timer so the row is recognised as started. */
  rawLabel: string
  /** The low end of a range. */
  seconds: number
  detected: StepTimer
}

/**
 * The detected timers of a step that nobody has started yet. A started timer (not cancelled) with the same label and
 * step uses up one detected timer, in order, so two "simmer" timers in one step are two rows.
 */
export function timerRows(step: Pick<RecipeStep, 'position' | 'timers'>, sessionTimers: readonly CookTimer[]): TimerRow[] {
  const used = sessionTimers.filter((t) => t.status !== 'cancelled' && t.stepPosition === step.position).map((t) => t.label.trim().toLowerCase())
  const rows: TimerRow[] = []
  step.timers.forEach((d, i) => {
    const at = used.indexOf(d.label.trim().toLowerCase())
    if (at !== -1) {
      used.splice(at, 1)
      return
    }
    rows.push({ key: `${step.position}:${i}`, stepPosition: step.position, label: capLabel(d.label), rawLabel: d.label, seconds: d.seconds, detected: d })
  })
  return rows
}

/**
 * Which timer takes over the screen: the one the user opened (`explicit`), else the single live
 * timer when it belongs to the current step. `muted` holds the timers whose takeover the user left by tapping the step
 * line, so the step view stays until they open it again.
 */
export function pickTakeover(live: readonly LiveTimer[], stepPosition: number, opts: { explicit?: string | null; muted?: ReadonlySet<string> } = {}): LiveTimer | null {
  if (opts.explicit) {
    const t = live.find((x) => x.id === opts.explicit)
    if (t) return t
  }
  if (live.length === 1 && live[0].stepPosition === stepPosition && !opts.muted?.has(live[0].id)) return live[0]
  return null
}

// ── the slab ──────────────────────────────────────────────────────────────

export interface SlabModel {
  kind: 'start' | 'done-cooking' | 'timer' | 'next' | 'finish' | 'skip-ahead'
  /** Small caps over the result. */
  label: string
  /** The result, 44 falling to 28 then two lines. */
  value: string
  /** The row whose timer the slab starts. */
  row?: TimerRow
}

interface SlabInput {
  title: string
  steps: readonly Pick<RecipeStep, 'position' | 'instruction' | 'timers'>[]
  currentStep: number
}

/** Prep's slab: START / Step 1 · Cut the chicken; a recipe with no steps goes straight to DONE COOKING. */
export function prepSlab(i: Pick<SlabInput, 'title' | 'steps'>): SlabModel {
  if (i.steps.length === 0) return { kind: 'done-cooking', label: 'Done cooking', value: i.title }
  return { kind: 'start', label: 'Start', value: `Step 1 · ${shortStep(i.steps[0].instruction) || i.title}` }
}

function thenText(next: Pick<RecipeStep, 'instruction'> | undefined): string {
  return next ? `then ${lowerFirst(shortStep(next.instruction))}` : 'then finish'
}

/** The slab of the step view. `rows` are the step's unstarted timers. */
export function stepSlab(i: SlabInput & { rows: readonly TimerRow[] }): SlabModel {
  const last = i.currentStep >= i.steps.length - 1
  const next = i.steps[i.currentStep + 1]
  const row = i.rows[0]
  if (row) return { kind: 'timer', label: `Start ${row.label.toLowerCase()}`, value: `${formatClock(row.seconds)} · ${thenText(next)}`, row }
  if (last) return { kind: 'finish', label: 'Finish', value: i.title }
  return { kind: 'next', label: `Next · step ${i.currentStep + 2} of ${i.steps.length}`, value: shortStep(next.instruction) || `Step ${i.currentStep + 2}` }
}

/** The slab under a timer takeover: skip ahead while it runs, the normal slab once it is done. */
export function takeoverSlab(i: SlabInput & { timer: LiveTimer }): SlabModel {
  const last = i.currentStep >= i.steps.length - 1
  if (last) return { kind: 'finish', label: 'Finish', value: i.title }
  const next = i.steps[i.currentStep + 1]
  const value = shortStep(next.instruction) || `Step ${i.currentStep + 2}`
  if (i.timer.status === 'done') return { kind: 'next', label: `Next · step ${i.currentStep + 2} of ${i.steps.length}`, value }
  return { kind: 'skip-ahead', label: 'Skip ahead · timer keeps running', value }
}

/** Tonight's slab while cooking: CONTINUE · STEP 4 OF 7 / the recipe title. */
export function continueSlab(session: Pick<CookSession, 'phase' | 'currentStep' | 'steps'>, title: string): SlabModel {
  const label = session.phase === 'prep' || session.steps.length === 0 ? 'Continue · prep' : `Continue · step ${session.currentStep + 1} of ${session.steps.length}`
  return { kind: 'next', label, value: title }
}

/** Seconds as the minutes the keypad sheet and the notes talk in: 900 -> "15 min". */
export function minutesText(sec: number): string {
  const m = Math.round(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`
}

/**
 * The substitutions as the cook sees them: applied in order, so "lime -> lemon" followed by "lemon -> lime" (an Undo) is
 * nothing at all. Returns original -> replacement for every ingredient that really ends up swapped.
 */
export function netSubstitutions(list: ReadonlyArray<{ original: string; replacement: string }>): Array<{ original: string; replacement: string }> {
  const cur = new Map<string, { original: string; now: string }>() // by lower-case current name
  for (const s of list) {
    const from = s.original.trim()
    const to = s.replacement.trim()
    if (!from || !to) continue
    const hit = cur.get(from.toLowerCase())
    cur.delete(from.toLowerCase())
    cur.set(to.toLowerCase(), { original: hit ? hit.original : from, now: to })
  }
  return [...cur.values()].filter((e) => e.original.toLowerCase() !== e.now.toLowerCase()).map((e) => ({ original: e.original, replacement: e.now }))
}
