// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { addDays, dayOfWeek, daysBetween, isValidDay, isoDay, weekDays, weekStartOf } from '../dates'
import { effectiveStatus, formatClock, formatDuration, progress, remainingSec } from '../../cook/timers'

describe('dates', () => {
  it('adds days across month and year ends and leap days', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })
  it('finds week starts for Monday and Sunday weeks', () => {
    expect(weekStartOf('2026-11-06', 1)).toBe('2026-11-02') // Friday
    expect(weekStartOf('2026-11-02', 1)).toBe('2026-11-02')
    expect(weekStartOf('2026-11-08', 1)).toBe('2026-11-02') // Sunday belongs to the Monday week
    expect(weekStartOf('2026-11-08', 0)).toBe('2026-11-08')
    expect(weekStartOf('2026-11-07', 0)).toBe('2026-11-01')
  })
  it('lists 7 days', () => {
    expect(weekDays('2026-11-02')).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'])
  })
  it('day of week and differences', () => {
    expect(dayOfWeek('2026-11-06')).toBe(5)
    expect(daysBetween('2026-11-06', '2026-11-13')).toBe(7)
    expect(daysBetween('2026-11-06', '2026-11-01')).toBe(-5)
  })
  it('validates', () => {
    expect(isValidDay('2026-02-29')).toBe(false)
    expect(isValidDay('2028-02-29')).toBe(true)
    expect(isValidDay('2026-13-01')).toBe(false)
    expect(isValidDay('tomorrow')).toBe(false)
  })
  it('formats a local date', () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
  it('does not move across DST changes', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
  })
})

describe('timer maths', () => {
  const running = { status: 'running' as const, endsAt: 100_000, remainingSec: null, durationSec: 60 }
  it('counts down from the end time', () => {
    expect(remainingSec(running, 40_000)).toBe(60)
    expect(remainingSec(running, 70_500)).toBe(30)
    expect(remainingSec(running, 99_999)).toBe(1)
    expect(remainingSec(running, 100_000)).toBe(0)
    expect(remainingSec(running, 500_000)).toBe(0)
  })
  it('a paused timer holds its remaining time', () => {
    expect(remainingSec({ status: 'paused', endsAt: null, remainingSec: 25, durationSec: 60 }, 9e9)).toBe(25)
  })
  it('done and cancelled are zero', () => {
    expect(remainingSec({ ...running, status: 'done' }, 0)).toBe(0)
    expect(remainingSec({ ...running, status: 'cancelled' }, 0)).toBe(0)
  })
  it('resolves status against the clock even if nothing wrote it down', () => {
    expect(effectiveStatus(running, 99_000)).toBe('running')
    expect(effectiveStatus(running, 100_000)).toBe('done')
    expect(effectiveStatus({ status: 'paused', endsAt: null }, 9e9)).toBe('paused')
  })
  it('progress is 0..1', () => {
    expect(progress(running, 40_000)).toBe(0)
    expect(progress(running, 70_000)).toBe(0.5)
    expect(progress(running, 1e9)).toBe(1)
    expect(progress({ ...running, durationSec: 0 }, 0)).toBe(1)
  })
  it('formats clocks and durations', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(45)).toBe('0:45')
    expect(formatClock(750)).toBe('12:30')
    expect(formatClock(3909)).toBe('1:05:09')
    expect(formatClock(-5)).toBe('0:00')
    expect(formatDuration(30)).toBe('30 s')
    expect(formatDuration(600)).toBe('10 min')
    expect(formatDuration(5400)).toBe('1 h 30 min')
    expect(formatDuration(7200)).toBe('2 h')
  })
})
