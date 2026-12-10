import { addDaysToKey } from './time.js'

export interface UsageRow { usage_date: string; minutes: number }

export function trendDays(rows: UsageRow[], today: string, days = 7) {
  return Array.from({ length: days }, (_, i) => {
    const date = addDaysToKey(today, i - (days - 1))
    const matching = rows.filter((row) => row.usage_date === date)
    return { date, minutes: matching.reduce((sum, row) => sum + row.minutes, 0), shared: matching.length > 0 }
  })
}
