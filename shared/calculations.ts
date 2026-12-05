export type AttendanceStatus = 'Present' | 'Absent' | 'Cancelled'
export type SubjectState = 'No Data' | 'Safe' | 'At Risk' | 'Critical'

export interface CalculationInput {
  historicalHeld: number
  historicalAttended: number
  recordedPresent: number
  recordedAbsent: number
  remainingClasses: number
  requiredPercentage: number
}

export interface SimulationScenario {
  missedClasses: number
  projectedHeld: number
  projectedAttended: number
  projectedPercentage: number | null
  meetsRequirement: boolean
}

export interface SubjectCalculation {
  totalHeld: number
  totalAttended: number
  totalAbsent: number
  percentage: number | null
  requiredPercentage: number
  maximumFutureAbsences: number
  safeLeaves: number
  recoveryClasses: number | null
  percentageIfMissOneClass: number | null
  percentageIfAttendAll: number | null
  canReachTarget: boolean
  state: SubjectState
  explanation: string
  scenarios: SimulationScenario[]
}

const round = (value: number) => Math.round(value * 10) / 10

function percent(attended: number, held: number): number | null {
  if (held <= 0) return null
  return round((attended / held) * 100)
}

/** Simulates having `missed` of the remaining classes absent, all others attended. */
export function simulate(input: CalculationInput, missedClasses: number): SimulationScenario {
  const totalHeld = input.historicalHeld + input.recordedPresent + input.recordedAbsent
  const totalAttended = input.historicalAttended + input.recordedPresent
  const remaining = Math.max(0, input.remainingClasses)
  const missed = Math.min(Math.max(0, missedClasses), remaining)
  const projectedHeld = totalHeld + remaining
  const projectedAttended = totalAttended + remaining - missed
  const projectedPercentage = percent(projectedAttended, projectedHeld)
  return {
    missedClasses: missed,
    projectedHeld,
    projectedAttended,
    projectedPercentage,
    meetsRequirement: projectedPercentage !== null && projectedPercentage + 1e-9 >= input.requiredPercentage,
  }
}

/**
 * Single source of truth for attendance, safe leaves and projections.
 * Cancelled classes never enter this function: they are excluded upstream.
 */
export function calculateSubject(input: CalculationInput): SubjectCalculation {
  const historicalHeld = Math.max(0, input.historicalHeld)
  const historicalAttended = Math.min(Math.max(0, input.historicalAttended), historicalHeld)
  const recordedPresent = Math.max(0, input.recordedPresent)
  const recordedAbsent = Math.max(0, input.recordedAbsent)
  const remainingClasses = Math.max(0, input.remainingClasses)
  const required = Math.min(100, Math.max(0, input.requiredPercentage)) / 100

  const totalHeld = historicalHeld + recordedPresent + recordedAbsent
  const totalAttended = historicalAttended + recordedPresent
  const totalAbsent = recordedAbsent + (historicalHeld - historicalAttended)
  const percentage = percent(totalAttended, totalHeld)

  const maximumFutureAbsences = Math.max(
    0,
    totalAttended + remainingClasses - Math.ceil(required * (totalHeld + remainingClasses)),
  )
  const safeLeaves = Math.min(maximumFutureAbsences, remainingClasses)

  let recoveryClasses: number | null = null
  if (percentage !== null && percentage + 1e-9 < required * 100) {
    if (required >= 1) {
      recoveryClasses = null
    } else {
      recoveryClasses = Math.max(0, Math.ceil((required * totalHeld - totalAttended) / (1 - required)))
    }
  } else if (percentage === null) {
    recoveryClasses = 0
  }

  const percentageIfMissOneClass = percent(totalAttended, totalHeld + 1)
  const best = simulate(input, 0)
  const canReachTarget = best.meetsRequirement

  let state: SubjectState = 'No Data'
  if (percentage !== null) {
    if (percentage + 1e-9 < required * 100) state = 'Critical'
    else if (percentage - required * 100 < 5) state = 'At Risk'
    else state = 'Safe'
  }

  let explanation: string
  if (percentage === null) {
    explanation = 'No classes recorded yet. Add classes to see your percentage and safe leaves.'
  } else if (safeLeaves === 0) {
    explanation = canReachTarget
      ? 'You cannot safely miss any more classes. Attend the remaining classes to stay on track.'
      : 'Even attending every remaining class will not reach the target. You cannot safely miss a class.'
  } else if (safeLeaves === remainingClasses && remainingClasses > 0) {
    explanation = `You can miss all ${remainingClasses} remaining class${remainingClasses === 1 ? '' : 'es'} and still meet ${round(required * 100)}%.`
  } else {
    explanation = `You can miss ${safeLeaves} of the ${remainingClasses} remaining class${remainingClasses === 1 ? '' : 'es'} and still meet ${round(required * 100)}%.`
  }

  return {
    totalHeld,
    totalAttended,
    totalAbsent,
    percentage,
    requiredPercentage: round(required * 100),
    maximumFutureAbsences,
    safeLeaves,
    recoveryClasses,
    percentageIfMissOneClass,
    percentageIfAttendAll: best.projectedPercentage,
    canReachTarget,
    state,
    explanation,
    scenarios: [0, 1, 2, 3].map((missed) => simulate(input, missed)),
  }
}

export function overallPercentage(subjects: CalculationInput[]): number | null {
  const held = subjects.reduce((sum, s) => sum + s.historicalHeld + s.recordedPresent + s.recordedAbsent, 0)
  const attended = subjects.reduce((sum, s) => sum + s.historicalAttended + s.recordedPresent, 0)
  return percent(attended, held)
}
