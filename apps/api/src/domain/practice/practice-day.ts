export const DEFAULT_TIME_ZONE = 'UTC'

const MS_PER_DAY = 86_400_000

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

function wallClock(at: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, Number(value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** The learner's calendar date, as YYYY-MM-DD. */
export function dayKey(at: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  return isoDay(wallClock(at, timeZone))
}

function startOfDayKey(key: string, timeZone: string): Date {
  const midnight = Date.parse(`${key}T00:00:00Z`)
  const offset = (ms: number) => wallClock(new Date(ms), timeZone) - ms
  const guess = midnight - offset(midnight)
  const start = midnight - offset(guess)
  // Some zones skip midnight when the clocks go forward: that day begins at the later instant.
  return new Date(dayKey(new Date(start), timeZone) === key ? start : Math.max(start, guess))
}

export function startOfDay(at: Date, timeZone: string = DEFAULT_TIME_ZONE): Date {
  return startOfDayKey(dayKey(at, timeZone), timeZone)
}

export function isWeekend(at: Date, timeZone: string = DEFAULT_TIME_ZONE): boolean {
  return [0, 6].includes(new Date(dayKey(at, timeZone)).getUTCDay())
}

/** Monday, like the week strip the count sits beside: a Sunday still belongs to its own week. */
export function startOfWeek(at: Date, timeZone: string = DEFAULT_TIME_ZONE): Date {
  const today = Date.parse(dayKey(at, timeZone))
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7
  return startOfDayKey(isoDay(today - sinceMonday * MS_PER_DAY), timeZone)
}

/** Consecutive practiced days up to today; a day not practiced yet does not break it. */
export function calculateStreak(days: string[], timeZone: string = DEFAULT_TIME_ZONE, now = new Date()): number {
  const practiced = new Set(days)
  let day = Date.parse(dayKey(now, timeZone))
  if (!practiced.has(isoDay(day))) day -= MS_PER_DAY
  let streak = 0
  while (practiced.has(isoDay(day))) {
    streak++
    day -= MS_PER_DAY
  }
  return streak
}
