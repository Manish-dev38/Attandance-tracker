/** India Standard Time is a fixed UTC+05:30 offset, so no DST library is needed. */
export const IST_OFFSET_MINUTES = 330
const DAY_MS = 86_400_000

export function istDateKey(date: Date = new Date()): string {
  return new Date(date.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10)
}

export function istHour(date: Date = new Date()): number {
  return Number(new Date(date.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(11, 13))
}

export function isAfter9PMIST(date: Date = new Date()): boolean {
  return istHour(date) >= 21
}

/** 1 = Monday ... 7 = Sunday */
export function weekdayFromDateKey(dateKey: string): number {
  const utcDay = new Date(`${dateKey}T00:00:00.000Z`).getUTCDay()
  return ((utcDay + 6) % 7) + 1
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

export function addDaysToKey(dateKey: string, days: number): string {
  const ms = new Date(`${dateKey}T00:00:00.000Z`).getTime() + days * DAY_MS
  return new Date(ms).toISOString().slice(0, 10)
}

export function daysBetweenKeys(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00.000Z`).getTime()
  const b = new Date(`${to}T00:00:00.000Z`).getTime()
  return Math.round((b - a) / DAY_MS)
}

/**
 * Dates whose 9 PM IST closure has passed, oldest first. Bounded to avoid
 * replaying an unbounded history after a long outage.
 */
export function pendingClosureDates(now: Date = new Date(), maxDays = 30): string[] {
  const today = istDateKey(now)
  const lastEligible = isAfter9PMIST(now) ? today : addDaysToKey(today, -1)
  const dates: string[] = []
  for (let i = Math.min(maxDays - 1, 29); i >= 0; i--) {
    dates.push(addDaysToKey(lastEligible, -i))
  }
  return dates
}

export function formatDateKey(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00.000Z`)
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
