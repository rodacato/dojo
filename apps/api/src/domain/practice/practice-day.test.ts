import { describe, expect, it } from 'vitest'
import { calculateStreak, dayKey, isTimeZone, isWeekend, startOfDay, startOfWeek } from './practice-day'

const MEXICO = 'America/Mexico_City'
// Wednesday, December 30 at 19:00 in Mexico City; already Thursday in UTC.
const EVENING = new Date('2026-12-31T01:00:00Z')

describe('practice day', () => {
  it('gives an evening kata its local date', () => {
    expect(dayKey(EVENING, MEXICO)).toBe('2026-12-30')
    expect(dayKey(EVENING)).toBe('2026-12-31')
  })

  it('starts the day at local midnight', () => {
    expect(startOfDay(EVENING, MEXICO).toISOString()).toBe('2026-12-30T06:00:00.000Z')
    expect(startOfDay(EVENING).toISOString()).toBe('2026-12-31T00:00:00.000Z')
    expect(startOfDay(EVENING, 'Asia/Kolkata').toISOString()).toBe('2026-12-30T18:30:00.000Z')
  })

  it.each([
    ['America/New_York', '2026-03-08T20:00:00Z', '2026-03-08T05:00:00.000Z'],
    ['America/New_York', '2026-11-01T20:00:00Z', '2026-11-01T04:00:00.000Z'],
    ['Asia/Beirut', '2026-03-29T12:00:00Z', '2026-03-28T22:00:00.000Z'],
    ['America/Santiago', '2026-09-06T15:00:00Z', '2026-09-06T04:00:00.000Z'],
  ])('finds the start of a day when the clocks change in %s', (zone, at, start) => {
    expect(startOfDay(new Date(at), zone).toISOString()).toBe(start)
  })

  it('starts the week on the local Monday, and keeps a Sunday in the week before', () => {
    expect(startOfWeek(EVENING, MEXICO).toISOString()).toBe('2026-12-28T06:00:00.000Z')
    expect(startOfWeek(new Date('2026-11-01T15:00:00Z')).toISOString()).toBe('2026-10-26T00:00:00.000Z')
    expect(startOfWeek(new Date('2026-12-28T03:00:00Z'), MEXICO).toISOString()).toBe('2026-12-21T06:00:00.000Z')
  })

  it('counts the streak up to the local today', () => {
    expect(calculateStreak(['2026-12-29', '2026-12-30'], MEXICO, EVENING)).toBe(2)
    expect(calculateStreak(['2026-12-28', '2026-12-29'], MEXICO, EVENING)).toBe(2)
    expect(calculateStreak(['2026-12-28', '2026-12-29'], 'UTC', EVENING)).toBe(0)
  })

  it('knows the local weekend', () => {
    const fridayEvening = new Date('2027-01-02T01:00:00Z')
    expect(isWeekend(fridayEvening, MEXICO)).toBe(false)
    expect(isWeekend(fridayEvening)).toBe(true)
  })

  it('refuses what is not a time zone', () => {
    expect(isTimeZone(MEXICO)).toBe(true)
    expect(isTimeZone("UTC'; DROP TABLE users")).toBe(false)
    expect(isTimeZone('')).toBe(false)
  })
})
