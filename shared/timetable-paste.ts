export interface ParsedSlot {
  weekday: number
  startPeriod: number
  endPeriod: number
  label: string
  room: string | null
  isClass: boolean
}

const DAYS: Record<string, number> = {
  MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
  MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6,
}

const NON_CLASS = /^(LUNCH|LIB|SPORTS|HOLIDAY|BREAK)$/i

/** Parses lines like: `MON 1=CN 5-7="CN LAB(324)" 4=LIB!` */
export function parseTimetablePaste(text: string): ParsedSlot[] {
  const slots: ParsedSlot[] = []
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const dayMatch = line.match(/^([A-Za-z]+)\b/)
    if (!dayMatch) throw new Error(`Missing weekday in line: ${line}`)
    const weekday = DAYS[dayMatch[1].toUpperCase()]
    if (!weekday) throw new Error(`Unknown weekday: ${dayMatch[1]}`)
    const rest = line.slice(dayMatch[0].length)
    const tokenPattern = /(\d+)(?:\s*-\s*(\d+))?\s*=\s*("[^"]+"|[^\s=!]+)(!)?/g
    let match: RegExpExecArray | null
    let found = false
    while ((match = tokenPattern.exec(rest)) !== null) {
      found = true
      const start = Number(match[1])
      const end = match[2] ? Number(match[2]) : start
      if (start < 1 || end > 99 || end < start) throw new Error(`Invalid period range in line: ${line}`)
      let label = match[3].replace(/^"|"$/g, '').trim()
      const forcedNonClass = Boolean(match[4])
      const roomMatch = label.match(/\(([^)]+)\)\s*$/)
      const room = roomMatch ? roomMatch[1].trim() : null
      if (roomMatch) label = label.replace(roomMatch[0], '').trim()
      if (!label) throw new Error(`Empty subject in line: ${line}`)
      slots.push({
        weekday,
        startPeriod: start,
        endPeriod: end,
        label,
        room,
        isClass: !forcedNonClass && !NON_CLASS.test(label),
      })
    }
    if (!found) throw new Error(`No period assignments in line: ${line}`)
  }
  const seen = new Set<string>()
  for (const slot of slots) {
    for (let period = slot.startPeriod; period <= slot.endPeriod; period++) {
      const key = `${slot.weekday}:${period}`
      if (seen.has(key)) throw new Error(`Overlapping assignment at day ${slot.weekday}, period ${period}`)
      seen.add(key)
    }
  }
  return slots
}
