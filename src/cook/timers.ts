// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Timer maths. Timers store an absolute end time while running and the remaining
 * seconds while paused, so a killed app or a locked phone loses nothing.
 */
import type { CookTimer, TimerStatus } from '../data/types'

export function remainingSec(t: Pick<CookTimer, 'status' | 'endsAt' | 'remainingSec' | 'durationSec'>, now: number): number {
  switch (t.status) {
    case 'running':
      return Math.max(0, Math.ceil(((t.endsAt ?? now) - now) / 1000))
    case 'paused':
      return Math.max(0, t.remainingSec ?? t.durationSec)
    case 'done':
      return 0
    default:
      return 0
  }
}

/** A running timer whose end time has passed is done, whether or not anything wrote that down. */
export function effectiveStatus(t: Pick<CookTimer, 'status' | 'endsAt'>, now: number): TimerStatus {
  return t.status === 'running' && t.endsAt !== null && t.endsAt <= now ? 'done' : t.status
}

/** 0..1 for a progress ring. */
export function progress(t: Pick<CookTimer, 'status' | 'endsAt' | 'remainingSec' | 'durationSec'>, now: number): number {
  if (t.durationSec <= 0) return 1
  return Math.min(1, Math.max(0, 1 - remainingSec(t, now) / t.durationSec))
}

/** "1:05:09", "12:30", "0:45". */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`
}

/** "10 min", "1 h 30 min", "45 s". */
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return `${s} s`
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
